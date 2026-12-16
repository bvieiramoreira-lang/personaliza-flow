/**
 * Integração Completa com a API v2 do Melhor Envio
 * Fluxo: Carrinho (/me/cart) -> Checkout (/me/shipment/checkout) -> Gerar (/me/shipment/generate)
 *        -> Imprimir PDF (/me/shipment/print) -> Rastrear (/me/shipment/tracking)
 */

const axios = require('axios');
const db = require('../database');

const SENDER_SETTING_KEYS = [
  'melhor_envio_token',
  'melhor_envio_env',
  'origin_cep',
  'default_markup_percent',
  'default_fixed_fee',
  'default_declared_unit_value',
  'sender_name',
  'sender_company_document',
  'sender_document',
  'sender_state_register',
  'sender_phone',
  'sender_email',
  'sender_address',
  'sender_number',
  'sender_complement',
  'sender_district',
  'sender_city',
  'sender_state',
  'melhor_envio_default_service_id',
  'melhor_envio_non_commercial'
];

const FALLBACK_SERVICES = [
  { id: 1, name: 'PAC', company: 'Correios' },
  { id: 2, name: 'SEDEX', company: 'Correios' },
  { id: 17, name: 'Mini Envios', company: 'Correios' },
  { id: 3, name: '.Package', company: 'Jadlog' },
  { id: 4, name: '.Com', company: 'Jadlog' },
  { id: 31, name: 'Express', company: 'Loggi' }
];

function onlyDigits(val) {
  return String(val || '').replace(/\D/g, '');
}

function getBaseUrl(env) {
  return env === 'sandbox'
    ? 'https://sandbox.melhorenvio.com.br/api/v2'
    : 'https://melhorenvio.com.br/api/v2';
}

function getCartDashboardUrl(env) {
  return env === 'sandbox'
    ? 'https://sandbox.melhorenvio.com.br/carrinho'
    : 'https://melhorenvio.com.br/carrinho';
}

function getHeaders(token, senderEmail) {
  const contact = (senderEmail || 'admpersonaliza1@gmail.com').trim();
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    'User-Agent': `PersonalizaFlow (${contact})`
  };
}

function extractMelhorEnvioError(err) {
  if (!err) return 'Erro desconhecido na comunicação com o Melhor Envio.';
  const resp = err.response;
  if (resp) {
    const status = resp.status;
    const data = resp.data;
    if (status === 401) {
      return 'Token do Melhor Envio inválido ou expirado (HTTP 401). Gere um novo token em Configurações.';
    }
    if (status === 403) {
      return 'Token sem permissão (escopo) para esta ação no Melhor Envio (HTTP 403).';
    }
    if (data) {
      if (typeof data === 'string') return `Melhor Envio (${status}): ${data.slice(0, 220)}`;
      if (data.errors && typeof data.errors === 'object') {
        const parts = Object.entries(data.errors).map(([field, msgs]) => {
          const msgStr = Array.isArray(msgs) ? msgs.join(', ') : String(msgs);
          return `${field}: ${msgStr}`;
        });
        if (parts.length > 0) return `Validação Melhor Envio (${status}): ${parts.join(' | ')}`;
      }
      if (data.error) return `Melhor Envio (${status}): ${typeof data.error === 'string' ? data.error : JSON.stringify(data.error)}`;
      if (data.message) return `Melhor Envio (${status}): ${data.message}`;
    }
    return `Erro HTTP ${status} no Melhor Envio.`;
  }
  return err.message || 'Falha de conexão com o Melhor Envio.';
}

function getMelhorEnvioConfig() {
  return new Promise((resolve) => {
    const placeholders = SENDER_SETTING_KEYS.map(() => '?').join(',');
    db.all(
      `SELECT key, value FROM settings WHERE key IN (${placeholders})`,
      SENDER_SETTING_KEYS,
      (err, rows) => {
        const map = {};
        if (!err && Array.isArray(rows)) {
          rows.forEach(r => { map[r.key] = r.value; });
        }
        const env = (map.melhor_envio_env || process.env.MELHOR_ENVIO_ENV || 'production').trim();
        const token = (map.melhor_envio_token || process.env.MELHOR_ENVIO_TOKEN || '').trim();
        const hasToken = Boolean(token && token !== 'your_melhor_envio_token_here');
        const parsedMarkup = parseFloat(map.default_markup_percent ?? process.env.DEFAULT_MARKUP_PERCENT ?? 10);
        const parsedFixed = parseFloat(map.default_fixed_fee ?? process.env.DEFAULT_FIXED_FEE ?? 0);
        const parsedDeclared = parseFloat(map.default_declared_unit_value ?? 10);

        resolve({
          token,
          hasToken,
          env,
          baseUrl: getBaseUrl(env),
          cartDashboardUrl: getCartDashboardUrl(env),
          originCep: onlyDigits(map.origin_cep || process.env.ORIGIN_CEP || '88133700'),
          defaultMarkup: isNaN(parsedMarkup) ? 10 : Math.max(0, parsedMarkup),
          defaultFixedFee: isNaN(parsedFixed) ? 0 : Math.max(0, parsedFixed),
          defaultDeclaredUnitValue: isNaN(parsedDeclared) ? 10 : Math.max(1, parsedDeclared),
          defaultServiceId: (map.melhor_envio_default_service_id || 'auto').trim(),
          nonCommercial: map.melhor_envio_non_commercial === undefined ? true : map.melhor_envio_non_commercial !== '0',
          sender: {
            name: (map.sender_name || '').trim(),
            company_document: onlyDigits(map.sender_company_document || ''),
            document: onlyDigits(map.sender_document || ''),
            state_register: (map.sender_state_register || '').trim(),
            phone: onlyDigits(map.sender_phone || ''),
            email: (map.sender_email || '').trim(),
            address: (map.sender_address || '').trim(),
            number: (map.sender_number || '').trim(),
            complement: (map.sender_complement || '').trim(),
            district: (map.sender_district || '').trim(),
            city: (map.sender_city || '').trim(),
            state: (map.sender_state || '').trim().toUpperCase(),
            postal_code: onlyDigits(map.origin_cep || process.env.ORIGIN_CEP || '88133700')
          }
        });
      }
    );
  });
}

function validateSenderConfig(config) {
  if (!config || !config.hasToken) {
    return 'Token do Melhor Envio não configurado. Cole o token em Configurações → Parâmetros & Credenciais Melhor Envio.';
  }
  const s = config.sender || {};
  const missing = [];
  if (!s.name) missing.push('Nome/Razão Social');
  if (!s.company_document && !s.document) missing.push('CNPJ ou CPF');
  if (!s.phone || s.phone.length < 10) missing.push('Telefone com DDD');
  if (!s.email) missing.push('E-mail');
  if (!s.address) missing.push('Endereço (Rua)');
  if (!s.number) missing.push('Número');
  if (!s.district) missing.push('Bairro');
  if (!s.city) missing.push('Cidade');
  if (!s.state || s.state.length !== 2) missing.push('UF');
  if (!s.postal_code || s.postal_code.length !== 8) missing.push('CEP de origem');

  if (missing.length > 0) {
    return `Complete os Dados do Remetente em Configurações antes de enviar etiquetas ao Melhor Envio. Faltando: ${missing.join(', ')}.`;
  }
  return null;
}

async function getBalance(configOverride) {
  const config = configOverride || await getMelhorEnvioConfig();
  if (!config.hasToken) {
    throw new Error('Token do Melhor Envio não configurado.');
  }
  try {
    const resp = await axios.get(`${config.baseUrl}/me/balance`, {
      headers: getHeaders(config.token, config.sender.email),
      timeout: 10000
    });
    const balanceVal = resp.data && resp.data.balance !== undefined ? parseFloat(resp.data.balance) : 0;
    return {
      balance: isNaN(balanceVal) ? 0 : balanceVal,
      raw: resp.data
    };
  } catch (err) {
    throw new Error(extractMelhorEnvioError(err));
  }
}

async function listServices(configOverride) {
  const config = configOverride || await getMelhorEnvioConfig();
  if (!config.hasToken) {
    return FALLBACK_SERVICES;
  }
  try {
    const resp = await axios.get(`${config.baseUrl}/me/shipment/services`, {
      headers: getHeaders(config.token, config.sender.email),
      timeout: 10000
    });
    const list = Array.isArray(resp.data) ? resp.data : [];
    const mapped = list
      .filter(s => s && s.id && s.name)
      .map(s => ({
        id: Number(s.id),
        name: String(s.name),
        company: s.company && s.company.name ? String(s.company.name) : ''
      }))
      .sort((a, b) => a.id - b.id);
    return mapped.length > 0 ? mapped : FALLBACK_SERVICES;
  } catch (err) {
    return FALLBACK_SERVICES;
  }
}

function normalizeVolumes(packages, fallbackWeight) {
  const src = Array.isArray(packages) && packages.length > 0
    ? packages
    : [{ weight: fallbackWeight || 0.3, height: 10, width: 15, length: 20 }];

  return src.map(p => ({
    height: Math.max(2, Math.round(parseFloat(p.height) || 10)),
    width: Math.max(11, Math.round(parseFloat(p.width) || 15)),
    length: Math.max(16, Math.round(parseFloat(p.length) || 20)),
    weight: Math.max(0.1, Number((parseFloat(p.weight) || 0.3).toFixed(3)))
  }));
}

async function resolveServiceIdForShipment({ shipment, volumes, preferredServiceId, nonCommercial, config }) {
  // 1. Se o admin escolheu um ID explícito (ex: 1 = PAC, 2 = SEDEX, 17 = Mini Envios)
  if (preferredServiceId && preferredServiceId !== 'auto') {
    const parsed = parseInt(preferredServiceId, 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }

  // 2. Se a remessa já possui um melhor_envio_service_id gravado
  if (shipment.melhor_envio_service_id && Number(shipment.melhor_envio_service_id) > 0) {
    return Number(shipment.melhor_envio_service_id);
  }

  // 3. Cotar ao vivo no Melhor Envio para descobrir o melhor serviço válido para este CEP/peso
  const destCep = onlyDigits(shipment.dest_cep);
  const resp = await axios.post(
    `${config.baseUrl}/me/shipment/calculate`,
    {
      from: { postal_code: config.sender.postal_code },
      to: { postal_code: destCep },
      volumes: volumes.map(v => ({ ...v, insurance_value: 0, quantity: 1 }))
    },
    {
      headers: getHeaders(config.token, config.sender.email),
      timeout: 12000
    }
  );

  const options = (Array.isArray(resp.data) ? resp.data : [])
    .filter(item => item && !item.error && item.price && item.id)
    .map(item => ({
      id: Number(item.id),
      carrier: String((item.company && item.company.name) || '').toLowerCase(),
      service: String(item.name || '').toLowerCase(),
      price: parseFloat(item.custom_price || item.price) || 9999
    }))
    .sort((a, b) => a.price - b.price);

  if (options.length === 0) {
    throw new Error(`Nenhuma transportadora disponível no Melhor Envio para o CEP ${destCep}.`);
  }

  // Se estiver usando Declaração de Conteúdo (sem NF-e), priorizar Correios (que aceita declaração de conteúdo sem exigir NF-e)
  const pool = nonCommercial
    ? (options.filter(o => o.carrier.includes('correio')).length > 0
      ? options.filter(o => o.carrier.includes('correio'))
      : options)
    : options;

  const targetService = String(shipment.selected_service || '').toLowerCase();
  const targetCarrier = String(shipment.selected_carrier || '').toLowerCase();

  const exactMatch = pool.find(o =>
    (targetService && o.service.includes(targetService.split(' ')[0])) &&
    (!targetCarrier || targetCarrier.includes(o.carrier) || o.carrier.includes(targetCarrier.split(' ')[0]))
  );

  return (exactMatch || pool[0]).id;
}

async function addShipmentToCart({
  shipment,
  items = [],
  packages = [],
  config,
  preferredServiceId = 'auto',
  nonCommercial = true,
  invoiceKey = '',
  unitaryFallbackValue = 10.0
}) {
  const destCep = onlyDigits(shipment.dest_cep);
  if (!destCep || destCep.length !== 8) {
    throw new Error('CEP de destino inválido (precisa ter 8 dígitos).');
  }
  if (!shipment.recipient_name || !shipment.dest_address || !shipment.dest_city || !shipment.dest_state) {
    throw new Error('Destinatário ou endereço incompleto (nome, rua, cidade e UF são obrigatórios).');
  }

  const volumes = normalizeVolumes(packages, shipment.total_weight);
  const serviceId = await resolveServiceIdForShipment({
    shipment,
    volumes,
    preferredServiceId,
    nonCommercial,
    config
  });

  const s = config.sender;
  const fromPayload = {
    name: s.name,
    phone: s.phone,
    email: s.email,
    address: s.address,
    number: s.number || 'S/N',
    complement: s.complement || '',
    district: s.district,
    city: s.city,
    state_abbr: s.state,
    country_id: 'BR',
    postal_code: s.postal_code
  };
  if (s.company_document && s.company_document.length === 14) {
    fromPayload.company_document = s.company_document;
    if (s.state_register) fromPayload.state_register = s.state_register;
  }
  if (s.document && s.document.length === 11) {
    fromPayload.document = s.document;
  }

  const recipientDoc = onlyDigits(shipment.recipient_document || shipment.client_cnpj_cpf || '');
  const recipientPhone = onlyDigits(shipment.recipient_phone || shipment.client_phone || s.phone || '');
  const recipientEmail = (shipment.recipient_email || shipment.client_email || s.email || '').trim();

  const toPayload = {
    name: String(shipment.recipient_name).trim(),
    phone: recipientPhone.length >= 10 ? recipientPhone : s.phone,
    email: recipientEmail || s.email,
    address: String(shipment.dest_address).trim(),
    number: String(shipment.dest_number || 'S/N').trim() || 'S/N',
    complement: String(shipment.dest_complement || '').trim(),
    district: String(shipment.dest_neighborhood || 'Centro').trim() || 'Centro',
    city: String(shipment.dest_city).trim(),
    state_abbr: String(shipment.dest_state).trim().toUpperCase().slice(0, 2),
    country_id: 'BR',
    postal_code: destCep
  };
  if (recipientDoc.length === 14) {
    toPayload.company_document = recipientDoc;
  } else if (recipientDoc.length === 11) {
    toPayload.document = recipientDoc;
  }

  const productsPayload = (Array.isArray(items) && items.length > 0)
    ? items.map(it => {
        const prodFiscalVal = parseFloat(it.fiscal_unit_value);
        const effVal = (!isNaN(prodFiscalVal) && prodFiscalVal > 0) ? prodFiscalVal : (Number(unitaryFallbackValue) || 10.0);
        return {
          name: String(it.product_name || it.product_code || 'Brinde Personalizado').slice(0, 120),
          quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
          unitary_value: Number(effVal.toFixed(2))
        };
      })
    : [{
        name: 'Pedido Personaliza Flow',
        quantity: 1,
        unitary_value: Number(unitaryFallbackValue) || 10.0
      }];

  const cleanInvoiceKey = onlyDigits(invoiceKey);
  const useNonCommercial = cleanInvoiceKey.length === 44 ? false : Boolean(nonCommercial);

  const tags = [{ tag: String(shipment.code || `REM-${shipment.id}`) }];
  if (shipment.external_order_id) {
    tags.push({ tag: `PED-${shipment.external_order_id}` });
  }

  // Monta lembrete resumido dos produtos (quantidade + nome + código) para sair impresso junto à etiqueta (options.reminder)
  const reminderParts = (Array.isArray(items) && items.length > 0)
    ? items.map(it => {
        const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
        const pName = String(it.product_name || '').replace(/\s+/g, ' ').trim();
        const pCode = String(it.product_code || '').replace(/\s+/g, ' ').trim();
        if (pName && pCode && !pName.toLowerCase().includes(pCode.toLowerCase())) {
          return `${qty}x ${pName} [${pCode}]`;
        }
        return `${qty}x ${pName || pCode || 'Brinde Personalizado'}`;
      })
    : [];
  const rawReminder = reminderParts.join(' | ').replace(/\s+/g, ' ').trim();
  const reminderText = rawReminder.length > 140 ? `${rawReminder.slice(0, 137)}...` : rawReminder;

  // Correios (PAC=1, SEDEX=2, Mini Envios=17) aceita seguro = 0 sem taxa extra.
  // Transportadoras privadas (Jadlog=3/4, Loggi=31, etc.) exigem insurance_value >= R$ 1,00 igual ao valor total dos produtos/NF.
  const isCorreios = [1, 2, 17].includes(Number(serviceId));
  const totalDeclaredValue = Number(
    productsPayload.reduce((sum, p) => sum + ((Number(p.quantity) || 1) * (Number(p.unitary_value) || 1)), 0).toFixed(2)
  );
  const effectiveInsuranceValue = isCorreios ? 0 : Math.max(1.0, totalDeclaredValue);

  const optionsPayload = {
    insurance_value: effectiveInsuranceValue,
    receipt: false,
    own_hand: false,
    reverse: false,
    non_commercial: useNonCommercial,
    platform: 'PersonalizaFlow',
    tags
  };
  if (reminderText) {
    optionsPayload.reminder = reminderText;
  }
  if (cleanInvoiceKey.length === 44) {
    optionsPayload.invoice = { key: cleanInvoiceKey };
  }

  const payload = {
    service: serviceId,
    from: fromPayload,
    to: toPayload,
    products: productsPayload,
    volumes,
    options: optionsPayload
  };

  try {
    const resp = await axios.post(`${config.baseUrl}/me/cart`, payload, {
      headers: getHeaders(config.token, config.sender.email),
      timeout: 15000
    });
    const created = resp.data || {};
    const finalServiceId = Number(created.service_id || (created.service && created.service.id) || serviceId);
    const fallbackSvc = FALLBACK_SERVICES.find(fs => fs.id === finalServiceId);
    const carrierName = (created.service && created.service.company && created.service.company.name)
      || (fallbackSvc ? fallbackSvc.company : null);
    const serviceName = (created.service && created.service.name)
      || (fallbackSvc ? fallbackSvc.name : null);
    const rawPrice = created.price !== undefined && created.price !== null
      ? parseFloat(created.price)
      : null;

    return {
      order_id: created.id || null,
      protocol: created.protocol || null,
      price: (rawPrice !== null && !isNaN(rawPrice)) ? rawPrice : null,
      service_id: finalServiceId,
      carrier_name: carrierName,
      service_name: serviceName,
      delivery_days: created.delivery_max || created.delivery_min || null,
      status: created.status || 'pending'
    };
  } catch (err) {
    throw new Error(extractMelhorEnvioError(err));
  }
}

async function getOrderDetails(orderId, config) {
  try {
    const resp = await axios.get(`${config.baseUrl}/me/orders/${encodeURIComponent(orderId)}`, {
      headers: getHeaders(config.token, config.sender.email),
      timeout: 12000
    });
    const ord = resp.data || {};
    const rawPrice = ord.price !== undefined && ord.price !== null ? parseFloat(ord.price) : null;
    const svcId = Number(ord.service_id || (ord.service && ord.service.id) || 0) || null;
    const fallbackSvc = svcId ? FALLBACK_SERVICES.find(fs => fs.id === svcId) : null;

    return {
      id: ord.id || orderId,
      protocol: ord.protocol || null,
      status: ord.status ? String(ord.status).toLowerCase() : null,
      tracking: ord.tracking ? String(ord.tracking).trim() : null,
      delivered_at: ord.delivered_at || null,
      posted_at: ord.posted_at || null,
      canceled_at: ord.canceled_at || null,
      price: (rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0) ? rawPrice : null,
      service_id: svcId,
      carrier_name: (ord.service && ord.service.company && ord.service.company.name) || (fallbackSvc ? fallbackSvc.company : null),
      service_name: (ord.service && ord.service.name) || (fallbackSvc ? fallbackSvc.name : null),
      delivery_days: ord.delivery_max || ord.delivery_min || null
    };
  } catch (err) {
    return null;
  }
}

async function cancelOrderInMelhorEnvio(orderId, meStatus, description, configOverride) {
  const config = configOverride || await getMelhorEnvioConfig();
  if (!config.hasToken || !orderId) {
    return { canceled: false, error: 'Token ou ID da etiqueta Melhor Envio indisponível.' };
  }

  const normalizedMeStatus = String(meStatus || '').toLowerCase();
  const headers = getHeaders(config.token, config.sender.email);
  const cancelDesc = String(description || 'Cancelado pelo administrador no Personaliza Flow').slice(0, 200);

  // 1. Se ainda está no carrinho/pendente, tentar remover do carrinho primeiro
  if (['', 'cart', 'pending'].includes(normalizedMeStatus)) {
    try {
      await axios.delete(`${config.baseUrl}/me/cart/${encodeURIComponent(orderId)}`, {
        headers,
        timeout: 15000
      });
      return { canceled: true, method: 'cart_delete' };
    } catch (delErr) {
      // Se já foi pago fora do Flow (404/422 no carrinho), tenta cancelar como etiqueta paga abaixo
      const status = delErr.response ? delErr.response.status : 0;
      if (status !== 404 && status !== 422) {
        return { canceled: false, error: extractMelhorEnvioError(delErr) };
      }
    }
  }

  // 2. Cancelar etiqueta paga/gerada (ainda não postada) via /me/shipment/cancel
  try {
    const resp = await axios.post(
      `${config.baseUrl}/me/shipment/cancel`,
      {
        order: {
          id: orderId,
          reason_id: 2,
          description: cancelDesc
        }
      },
      {
        headers,
        timeout: 15000
      }
    );
    return { canceled: true, method: 'shipment_cancel', data: resp.data };
  } catch (err) {
    return { canceled: false, error: extractMelhorEnvioError(err) };
  }
}

async function postOrdersChunked(endpointPath, orderIds, extraBody, config, chunkSize = 50) {
  const results = [];
  for (let i = 0; i < orderIds.length; i += chunkSize) {
    const chunk = orderIds.slice(i, i + chunkSize);
    try {
      const resp = await axios.post(
        `${config.baseUrl}${endpointPath}`,
        { ...(extraBody || {}), orders: chunk },
        {
          headers: getHeaders(config.token, config.sender.email),
          timeout: 30000
        }
      );
      results.push({ ok: true, orders: chunk, data: resp.data });
    } catch (err) {
      results.push({ ok: false, orders: chunk, error: extractMelhorEnvioError(err), raw: err.response?.data });
    }
  }
  return results;
}

async function checkoutOrders(orderIds, config) {
  return postOrdersChunked('/me/shipment/checkout', orderIds, {}, config, 50);
}

async function generateLabels(orderIds, config) {
  return postOrdersChunked('/me/shipment/generate', orderIds, {}, config, 50);
}

async function printLabels(orderIds, mode = 'public', config) {
  return postOrdersChunked('/me/shipment/print', orderIds, { mode }, config, 100);
}

async function trackOrders(orderIds, config) {
  const chunks = await postOrdersChunked('/me/shipment/tracking', orderIds, {}, config, 50);
  const merged = {};
  const errors = [];

  chunks.forEach(c => {
    if (c.ok && c.data && typeof c.data === 'object') {
      Object.assign(merged, c.data);
    } else if (!c.ok) {
      errors.push(c.error);
    }
  });

  return { trackingMap: merged, errors };
}

module.exports = {
  SENDER_SETTING_KEYS,
  FALLBACK_SERVICES,
  getMelhorEnvioConfig,
  validateSenderConfig,
  getBalance,
  listServices,
  addShipmentToCart,
  checkoutOrders,
  generateLabels,
  printLabels,
  trackOrders,
  getOrderDetails,
  cancelOrderInMelhorEnvio,
  extractMelhorEnvioError,
  getCartDashboardUrl
};
