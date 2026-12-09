/**
 * Integração com a API v3 do Bling (OAuth 2.0 + Emissão de NF-e de Remessa de Brinde)
 * Endpoints oficiais:
 *  - Authorize: https://www.bling.com.br/Api/v3/oauth/authorize
 *  - Token:     https://api.bling.com.br/Api/v3/oauth/token
 *  - API Base:  https://api.bling.com.br/Api/v3
 */

const axios = require('axios');
const crypto = require('crypto');
const db = require('../database');

const BLING_AUTHORIZE_URL = 'https://www.bling.com.br/Api/v3/oauth/authorize';
const BLING_API_BASE_URL = 'https://api.bling.com.br/Api/v3';
const BLING_TOKEN_URL = `${BLING_API_BASE_URL}/oauth/token`;

const BLING_SETTING_KEYS = [
  'bling_client_id',
  'bling_client_secret',
  'bling_access_token',
  'bling_refresh_token',
  'bling_token_expires_at',
  'bling_natureza_operacao_id',
  'bling_natureza_operacao_label',
  'bling_default_ncm',
  'bling_default_unit_value',
  'bling_default_origin',
  'bling_default_obs',
  'bling_default_frete_por_conta',
  'bling_auto_emit_before_me_cart',
  'bling_connected_at'
];

// Armazena states OAuth temporários em memória (TTL 15 minutos) para proteção CSRF
const pendingOAuthStates = new Map();
let inFlightRefreshPromise = null;

function onlyDigits(val) {
  return String(val || '').replace(/\D/g, '');
}

function formatNcm(val) {
  const digits = onlyDigits(val).slice(0, 8);
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return String(val || '').trim();
}

function formatCep(val) {
  const digits = onlyDigits(val).slice(0, 8);
  if (digits.length === 8) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

function getBrasiliaDateTimeString() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(now);

  const get = (type) => (parts.find(p => p.type === type) || {}).value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}:${get('second')}`;
}

function saveSettingsEntries(entries) {
  return new Promise((resolve, reject) => {
    const pairs = Object.entries(entries || {}).filter(([, v]) => v !== undefined);
    if (pairs.length === 0) return resolve();

    const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    pairs.forEach(([k, v]) => {
      stmt.run(k, v === null ? '' : String(v));
    });
    stmt.finalize((err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function getBlingConfig() {
  return new Promise((resolve) => {
    const placeholders = BLING_SETTING_KEYS.map(() => '?').join(',');
    db.all(
      `SELECT key, value FROM settings WHERE key IN (${placeholders})`,
      BLING_SETTING_KEYS,
      (err, rows) => {
        const map = {};
        if (!err && Array.isArray(rows)) {
          rows.forEach(r => { map[r.key] = r.value; });
        }

        const clientId = (map.bling_client_id || process.env.BLING_CLIENT_ID || '').trim();
        const clientSecret = (map.bling_client_secret || process.env.BLING_CLIENT_SECRET || '').trim();
        const accessToken = (map.bling_access_token || '').trim();
        const refreshToken = (map.bling_refresh_token || '').trim();
        const expiresAt = parseInt(map.bling_token_expires_at || '0', 10) || 0;
        const parsedUnitVal = parseFloat(map.bling_default_unit_value);
        const parsedOrigin = parseInt(map.bling_default_origin ?? '0', 10);
        const parsedFrete = parseInt(map.bling_default_frete_por_conta ?? '0', 10);

        resolve({
          clientId,
          clientSecret,
          hasCredentials: Boolean(clientId && clientSecret),
          accessToken,
          refreshToken,
          expiresAt,
          isConnected: Boolean(clientId && clientSecret && (accessToken || refreshToken)),
          connectedAt: map.bling_connected_at || '',
          naturezaOperacaoId: (map.bling_natureza_operacao_id || '').trim(),
          naturezaOperacaoLabel: (map.bling_natureza_operacao_label || '').trim(),
          defaultNcm: (map.bling_default_ncm || '3926.90.90').trim(),
          defaultUnitValue: (!isNaN(parsedUnitVal) && parsedUnitVal > 0) ? parsedUnitVal : 10.0,
          defaultOrigin: (!isNaN(parsedOrigin) && parsedOrigin >= 0 && parsedOrigin <= 8) ? parsedOrigin : 0,
          defaultObs: (map.bling_default_obs || 'Remessa de brindes promocionais sem valor comercial.').trim(),
          defaultFretePorConta: (!isNaN(parsedFrete) && [0, 1, 2, 3, 4, 9].includes(parsedFrete)) ? parsedFrete : 0,
          autoEmitBeforeMeCart: map.bling_auto_emit_before_me_cart === undefined ? true : map.bling_auto_emit_before_me_cart !== '0'
        });
      }
    );
  });
}

function createOAuthState(redirectUri) {
  const now = Date.now();
  // Limpar states expirados
  for (const [key, meta] of pendingOAuthStates.entries()) {
    if (now - meta.createdAt > 15 * 60 * 1000) {
      pendingOAuthStates.delete(key);
    }
  }
  const state = crypto.randomBytes(20).toString('hex');
  pendingOAuthStates.set(state, { createdAt: now, redirectUri });
  return state;
}

function consumeOAuthState(state) {
  if (!state) return null;
  const meta = pendingOAuthStates.get(state);
  if (!meta) return null;
  pendingOAuthStates.delete(state);
  if (Date.now() - meta.createdAt > 15 * 60 * 1000) return null;
  return meta;
}

function buildAuthorizeUrl(config, _redirectUri, state) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    state
  });
  return `${BLING_AUTHORIZE_URL}?${params.toString()}`;
}

function extractBlingError(err) {
  if (!err) return 'Erro desconhecido na comunicação com o Bling.';
  const resp = err.response;
  if (resp) {
    const status = resp.status;
    const data = resp.data;
    if (status === 401) {
      return 'Sessão OAuth do Bling expirada ou inválida (HTTP 401). Reconecte o Bling em Configurações.';
    }
    if (status === 403) {
      return 'O aplicativo Bling não tem permissão/escopo para Notas Fiscais (NF-e) ou Naturezas de Operação (HTTP 403). Verifique os escopos no Bling Dev.';
    }
    if (status === 429) {
      return 'Limite de requisições do Bling atingido (HTTP 429). Aguarde alguns segundos e tente novamente.';
    }
    if (data && typeof data === 'object') {
      const errObj = data.error || data;
      const parts = [];
      if (errObj.description) parts.push(errObj.description);
      else if (errObj.message) parts.push(errObj.message);

      if (Array.isArray(errObj.fields) && errObj.fields.length > 0) {
        const fieldMsgs = errObj.fields.map(f => {
          const elem = f.element ? `${f.element}: ` : '';
          return `${elem}${f.msg || f.message || JSON.stringify(f)}`;
        });
        parts.push(fieldMsgs.join(' | '));
      }
      if (parts.length > 0) {
        return `Bling (${status}): ${parts.join(' — ')}`;
      }
    }
    if (typeof data === 'string' && data.trim()) {
      return `Bling (${status}): ${data.slice(0, 260)}`;
    }
    return `Erro HTTP ${status} ao comunicar com o Bling.`;
  }
  return err.message || 'Falha de conexão com a API do Bling.';
}

async function exchangeCodeForTokens(code) {
  const config = await getBlingConfig();
  if (!config.hasCredentials) {
    throw new Error('Client ID e Client Secret do Bling não estão configurados.');
  }

  const basicAuth = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  const formBody = new URLSearchParams({
    grant_type: 'authorization_code',
    code: String(code).trim()
  });

  try {
    const resp = await axios.post(BLING_TOKEN_URL, formBody.toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: '1.0',
        Authorization: `Basic ${basicAuth}`
      },
      timeout: 15000
    });

    const data = resp.data || {};
    if (!data.access_token) {
      throw new Error('O Bling não retornou um access_token válido.');
    }

    const expiresInSec = parseInt(data.expires_in, 10) || 21600;
    const expiresAt = Date.now() + Math.max(60, expiresInSec - 120) * 1000;

    await saveSettingsEntries({
      bling_access_token: data.access_token,
      bling_refresh_token: data.refresh_token || config.refreshToken || '',
      bling_token_expires_at: String(expiresAt),
      bling_connected_at: new Date().toISOString()
    });

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || '',
      expiresAt
    };
  } catch (err) {
    throw new Error(extractBlingError(err));
  }
}

async function refreshBlingAccessToken() {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    const config = await getBlingConfig();
    if (!config.hasCredentials || !config.refreshToken) {
      throw new Error('Conexão com o Bling expirada. Clique em "Conectar com Bling" em Configurações.');
    }

    const basicAuth = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
    const formBody = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: config.refreshToken
    });

    try {
      const resp = await axios.post(BLING_TOKEN_URL, formBody.toString(), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: '1.0',
          Authorization: `Basic ${basicAuth}`
        },
        timeout: 15000
      });

      const data = resp.data || {};
      if (!data.access_token) {
        throw new Error('O Bling não retornou novo access_token na renovação.');
      }

      const expiresInSec = parseInt(data.expires_in, 10) || 21600;
      const expiresAt = Date.now() + Math.max(60, expiresInSec - 120) * 1000;

      // IMPORTANTE: Bling invalida o refresh_token anterior, então sempre salvamos o novo
      await saveSettingsEntries({
        bling_access_token: data.access_token,
        bling_refresh_token: data.refresh_token || config.refreshToken,
        bling_token_expires_at: String(expiresAt)
      });

      return data.access_token;
    } catch (err) {
      const msg = extractBlingError(err);
      throw new Error(`Falha ao renovar token do Bling: ${msg}`);
    }
  })();

  try {
    return await inFlightRefreshPromise;
  } finally {
    inFlightRefreshPromise = null;
  }
}

async function getValidAccessToken(forceRefresh = false) {
  const config = await getBlingConfig();
  if (!config.isConnected) {
    throw new Error('Bling não conectado. Configure Client ID/Secret e clique em "Conectar com Bling" em Configurações.');
  }

  const isExpired = !config.accessToken || !config.expiresAt || Date.now() >= config.expiresAt;
  if (forceRefresh || isExpired) {
    return refreshBlingAccessToken();
  }
  return config.accessToken;
}

async function blingRequest(method, endpoint, { data = undefined, params = undefined, retryOn401 = true } = {}) {
  let token = await getValidAccessToken(false);
  const url = `${BLING_API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const doCall = (accessToken) => axios({
    method,
    url,
    data,
    params,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: '1.0',
      'Content-Type': 'application/json'
    },
    timeout: 25000
  });

  try {
    const resp = await doCall(token);
    return resp.data;
  } catch (err) {
    if (err.response && err.response.status === 401 && retryOn401) {
      token = await getValidAccessToken(true);
      try {
        const retryResp = await doCall(token);
        return retryResp.data;
      } catch (retryErr) {
        throw new Error(extractBlingError(retryErr));
      }
    }
    throw new Error(extractBlingError(err));
  }
}

function mapBlingSituacao(code) {
  const num = parseInt(code, 10);
  const map = {
    1: { status: 'pendente', label: 'Pendente (Rascunho no Bling)' },
    2: { status: 'cancelada', label: 'Cancelada' },
    3: { status: 'processando', label: 'Aguardando recibo SEFAZ' },
    4: { status: 'rejeitada', label: 'Rejeitada pela SEFAZ' },
    5: { status: 'autorizada', label: 'Autorizada pela SEFAZ' },
    6: { status: 'autorizada', label: 'Emitida DANFE' },
    7: { status: 'autorizada', label: 'Registrada' },
    8: { status: 'processando', label: 'Aguardando protocolo SEFAZ' },
    9: { status: 'rejeitada', label: 'Denegada pela SEFAZ' },
    10: { status: 'processando', label: 'Consultando situação SEFAZ' },
    11: { status: 'rejeitada', label: 'Bloqueada' }
  };
  return map[num] || { status: 'pendente', label: `Situação Bling (${code ?? 'desconhecida'})` };
}

function extractNfeSummary(rawResp) {
  const d = (rawResp && rawResp.data) ? rawResp.data : (rawResp || {});
  const situacaoCode = d.situacao !== undefined ? parseInt(d.situacao, 10) : null;
  const mapped = situacaoCode !== null && !isNaN(situacaoCode)
    ? mapBlingSituacao(situacaoCode)
    : { status: 'pendente', label: 'Criada no Bling' };

  const chaveAcesso = onlyDigits(d.chaveAcesso || d.chave || '');
  const linkDanfe = d.linkDanfe || d.linkPDF || d.danfe || '';
  const linkXml = d.xml || d.linkXml || '';

  return {
    id: d.id ? String(d.id) : null,
    numero: d.numero ? String(d.numero) : '',
    serie: d.serie !== undefined && d.serie !== null ? String(d.serie) : '',
    situacaoCode,
    status: mapped.status,
    statusLabel: mapped.label,
    chaveAcesso: chaveAcesso.length === 44 ? chaveAcesso : (d.chaveAcesso || ''),
    linkDanfe: String(linkDanfe || '').trim(),
    linkXml: String(linkXml || '').trim(),
    dataEmissao: d.dataEmissao || '',
    raw: d
  };
}

async function listNaturezasOperacao() {
  const resp = await blingRequest('GET', '/naturezas-operacoes', {
    params: { situacao: 1, limite: 100 }
  });
  const list = Array.isArray(resp && resp.data) ? resp.data : [];
  return list.map(n => ({
    id: String(n.id),
    descricao: n.descricao || `Natureza #${n.id}`,
    padrao: n.padrao || 0,
    situacao: n.situacao || 1
  }));
}

function buildNfePayload({
  naturezaOperacaoId,
  recipient,
  address,
  items,
  transport,
  observations
}) {
  const docDigits = onlyDigits(recipient.document);
  const isPJ = docDigits.length === 14;
  const tipoPessoa = isPJ ? 'J' : 'F';

  // Indicador de IE: 1=Contribuinte, 2=Isento, 9=Não contribuinte
  const rawIndicadorIe = parseInt(recipient.indicadorIe, 10);
  const contribuinte = [1, 2, 9].includes(rawIndicadorIe)
    ? rawIndicadorIe
    : (isPJ && recipient.ie && String(recipient.ie).trim().toUpperCase() !== 'ISENTO' ? 1 : 9);

  const contatoPayload = {
    nome: String(recipient.name || '').trim().slice(0, 120),
    tipoPessoa,
    numeroDocumento: docDigits,
    contribuinte,
    endereco: {
      endereco: String(address.street || '').trim().slice(0, 120),
      numero: String(address.number || 'S/N').trim().slice(0, 20),
      complemento: String(address.complement || '').trim().slice(0, 60),
      bairro: String(address.neighborhood || 'Centro').trim().slice(0, 60),
      cep: formatCep(address.cep),
      municipio: String(address.city || '').trim().slice(0, 60),
      uf: String(address.state || '').trim().toUpperCase().slice(0, 2),
      pais: 'BRASIL'
    }
  };

  if (contribuinte === 1 && recipient.ie && String(recipient.ie).trim()) {
    contatoPayload.ie = String(recipient.ie).trim();
  }
  const phoneDigits = onlyDigits(recipient.phone);
  if (phoneDigits.length >= 10) {
    contatoPayload.telefone = phoneDigits;
  }
  if (recipient.email && String(recipient.email).trim()) {
    contatoPayload.email = String(recipient.email).trim();
  }

  const itensPayload = items.map((it, idx) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const unitVal = Math.max(0.01, Number(parseFloat(it.unit_value || 0).toFixed(2)) || 10.0);
    const originVal = parseInt(it.origin, 10);
    const ncmFormatted = formatNcm(it.ncm);

    const itemObj = {
      codigo: String(it.sku || `ITEM-${idx + 1}`).trim().slice(0, 60),
      descricao: String(it.name || it.sku || 'Brinde Personalizado').trim().slice(0, 120),
      unidade: String(it.unit || 'UN').trim().toUpperCase().slice(0, 6),
      quantidade: qty,
      valor: unitVal,
      tipo: 'P',
      origem: (!isNaN(originVal) && originVal >= 0 && originVal <= 8) ? originVal : 0
    };
    if (ncmFormatted) {
      itemObj.classificacaoFiscal = ncmFormatted;
    }
    return itemObj;
  });

  const payload = {
    tipo: 1, // 1 = Saída
    finalidade: 1, // 1 = NF-e normal
    dataOperacao: getBrasiliaDateTimeString(),
    contato: contatoPayload,
    itens: itensPayload
  };

  if (naturezaOperacaoId) {
    payload.naturezaOperacao = { id: Number(naturezaOperacaoId) };
  }

  const fretePorConta = parseInt(transport && transport.fretePorConta, 10);
  const transportePayload = {
    fretePorConta: [0, 1, 2, 3, 4, 9].includes(fretePorConta) ? fretePorConta : 0
  };
  if (transport && transport.carrierName && String(transport.carrierName).trim()) {
    transportePayload.transportador = {
      nome: String(transport.carrierName).trim().slice(0, 60)
    };
  }
  const totalVols = Math.max(1, parseInt(transport && transport.totalVolumes, 10) || 1);
  const totalWeight = parseFloat(transport && transport.totalWeight) || 0;
  transportePayload.volume = {
    quantidade: totalVols,
    especie: 'CAIXA',
    pesoBruto: Number(totalWeight.toFixed(3)),
    pesoLiquido: Number(totalWeight.toFixed(3))
  };
  payload.transporte = transportePayload;

  if (observations && String(observations).trim()) {
    payload.observacoes = String(observations).trim().slice(0, 2000);
  }

  return payload;
}

async function createNfeInBling(nfePayload) {
  const resp = await blingRequest('POST', '/nfe', { data: nfePayload });
  return extractNfeSummary(resp);
}

async function sendNfeToSefaz(blingNfeId, { enviarEmail = false } = {}) {
  const resp = await blingRequest('POST', `/nfe/${blingNfeId}/enviar`, {
    params: enviarEmail ? { enviarEmail: true } : undefined
  });
  return resp;
}

async function getNfeDetails(blingNfeId) {
  const resp = await blingRequest('GET', `/nfe/${blingNfeId}`);
  return extractNfeSummary(resp);
}

async function disconnectBling() {
  await saveSettingsEntries({
    bling_access_token: '',
    bling_refresh_token: '',
    bling_token_expires_at: '',
    bling_connected_at: ''
  });
}

module.exports = {
  getBlingConfig,
  saveSettingsEntries,
  createOAuthState,
  consumeOAuthState,
  buildAuthorizeUrl,
  exchangeCodeForTokens,
  refreshBlingAccessToken,
  blingRequest,
  listNaturezasOperacao,
  buildNfePayload,
  createNfeInBling,
  sendNfeToSefaz,
  getNfeDetails,
  disconnectBling,
  extractNfeSummary,
  mapBlingSituacao,
  onlyDigits,
  formatNcm
};
