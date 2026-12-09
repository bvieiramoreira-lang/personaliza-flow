const express = require('express');
const router = express.Router();
const db = require('../database');
const { quoteFreight } = require('../services/freightService');
const {
  getMelhorEnvioConfig,
  validateSenderConfig,
  getBalance,
  listServices
} = require('../services/melhorEnvioService');
const { getBlingConfig } = require('../services/blingService');

function maskSecretToken(token) {
  if (!token || token.length < 20) return '';
  return `${token.slice(0, 12)}...${token.slice(-10)}`;
}

// Obter configurações (Token do Melhor Envio nunca é enviado inteiro na rede)
router.get('/', (req, res) => {
  db.all('SELECT * FROM settings', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Erro ao carregar configurações.' });
    const settingsMap = {};
    rows.forEach(r => { settingsMap[r.key] = r.value; });

    const effectiveToken = (settingsMap.melhor_envio_token || process.env.MELHOR_ENVIO_TOKEN || '').trim();
    const hasToken = Boolean(effectiveToken && effectiveToken !== 'your_melhor_envio_token_here');

    res.json({
      origin_cep: settingsMap.origin_cep || process.env.ORIGIN_CEP || '88133700',
      default_markup_percent: settingsMap.default_markup_percent !== undefined ? settingsMap.default_markup_percent : (process.env.DEFAULT_MARKUP_PERCENT || '10.0'),
      default_fixed_fee: settingsMap.default_fixed_fee !== undefined ? settingsMap.default_fixed_fee : (process.env.DEFAULT_FIXED_FEE || '0'),
      default_declared_unit_value: settingsMap.default_declared_unit_value !== undefined ? settingsMap.default_declared_unit_value : '10.00',
      freight_provider: 'melhor_envio',
      melhor_envio_env: settingsMap.melhor_envio_env || process.env.MELHOR_ENVIO_ENV || 'production',
      melhor_envio_token_masked: req.isAdmin && hasToken ? maskSecretToken(effectiveToken) : '',
      has_melhor_envio_token: hasToken,
      melhor_envio_default_service_id: settingsMap.melhor_envio_default_service_id || 'auto',
      melhor_envio_non_commercial: settingsMap.melhor_envio_non_commercial === undefined ? '1' : settingsMap.melhor_envio_non_commercial,
      sender_name: settingsMap.sender_name || '',
      sender_company_document: settingsMap.sender_company_document || '',
      sender_document: settingsMap.sender_document || '',
      sender_state_register: settingsMap.sender_state_register || '',
      sender_phone: settingsMap.sender_phone || '',
      sender_email: settingsMap.sender_email || '',
      sender_address: settingsMap.sender_address || '',
      sender_number: settingsMap.sender_number || '',
      sender_complement: settingsMap.sender_complement || '',
      sender_district: settingsMap.sender_district || '',
      sender_city: settingsMap.sender_city || '',
      sender_state: settingsMap.sender_state || ''
    });
  });
});

// Atualizar configurações globais, dados do remetente e credenciais Melhor Envio (Somente Admin)
router.put('/', (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  }

  const body = req.body || {};
  const { origin_cep, default_markup_percent, default_fixed_fee, default_declared_unit_value, melhor_envio_token, melhor_envio_env } = body;

  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');

  if (origin_cep !== undefined) stmt.run('origin_cep', String(origin_cep).replace(/\D/g, ''));
  if (default_markup_percent !== undefined) {
    const parsedPct = parseFloat(String(default_markup_percent).replace(',', '.'));
    stmt.run('default_markup_percent', isNaN(parsedPct) ? '0' : String(Math.max(0, parsedPct)));
  }
  if (default_fixed_fee !== undefined) {
    const parsedFixed = parseFloat(String(default_fixed_fee).replace(',', '.'));
    stmt.run('default_fixed_fee', isNaN(parsedFixed) ? '0' : String(Math.max(0, parsedFixed)));
  }
  if (default_declared_unit_value !== undefined) {
    const parsedDeclared = parseFloat(String(default_declared_unit_value).replace(',', '.'));
    stmt.run('default_declared_unit_value', isNaN(parsedDeclared) ? '10' : String(Math.max(1, parsedDeclared)));
  }
  if (melhor_envio_env !== undefined) stmt.run('melhor_envio_env', String(melhor_envio_env).trim());

  // Campos do Remetente e Padrões de Etiqueta Melhor Envio
  const textFields = [
    'sender_name',
    'sender_state_register',
    'sender_email',
    'sender_address',
    'sender_number',
    'sender_complement',
    'sender_district',
    'sender_city',
    'melhor_envio_default_service_id'
  ];
  textFields.forEach(k => {
    if (body[k] !== undefined) stmt.run(k, String(body[k]).trim());
  });

  if (body.sender_company_document !== undefined) {
    stmt.run('sender_company_document', String(body.sender_company_document).replace(/\D/g, ''));
  }
  if (body.sender_document !== undefined) {
    stmt.run('sender_document', String(body.sender_document).replace(/\D/g, ''));
  }
  if (body.sender_phone !== undefined) {
    stmt.run('sender_phone', String(body.sender_phone).replace(/\D/g, ''));
  }
  if (body.sender_state !== undefined) {
    stmt.run('sender_state', String(body.sender_state).trim().toUpperCase().slice(0, 2));
  }
  if (body.melhor_envio_non_commercial !== undefined) {
    const val = (body.melhor_envio_non_commercial === false || body.melhor_envio_non_commercial === '0' || body.melhor_envio_non_commercial === 0) ? '0' : '1';
    stmt.run('melhor_envio_non_commercial', val);
  }

  // Só substitui o token se o Admin digitou um novo token completo (não vazio e não mascarado)
  if (melhor_envio_token !== undefined) {
    const cleanTok = String(melhor_envio_token).trim().replace(/^Bearer\s+/i, '').replace(/\s+/g, '');
    if (cleanTok !== '' && !cleanTok.includes('...')) {
      stmt.run('melhor_envio_token', cleanTok);
    }
  }
  stmt.run('freight_provider', 'melhor_envio');

  stmt.finalize((err) => {
    if (err) return res.status(500).json({ error: 'Erro ao salvar configurações.' });
    res.json({ message: 'Configurações do Melhor Envio e remetente atualizadas com sucesso!' });
  });
});

// Verificar conexão, saldo da carteira e serviços disponíveis no Melhor Envio (Somente Admin)
router.get('/melhor-envio/account', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  }

  try {
    const config = await getMelhorEnvioConfig();
    const blingCfg = await getBlingConfig();
    const blingReady = Boolean(blingCfg && blingCfg.isConnected && blingCfg.naturezaOperacaoId);
    const blingMeta = {
      bling_connected: Boolean(blingCfg && blingCfg.isConnected),
      bling_ready: blingReady,
      bling_natureza_label: (blingCfg && blingCfg.naturezaOperacaoLabel) || '',
      bling_auto_emit_before_me_cart: Boolean(blingReady && blingCfg.autoEmitBeforeMeCart)
    };
    const senderError = validateSenderConfig(config);
    const services = await listServices(config);

    if (!config.hasToken) {
      return res.json({
        connected: false,
        env: config.env,
        cart_url: config.cartDashboardUrl,
        balance: null,
        services,
        sender_ready: !senderError,
        sender_warning: senderError,
        ...blingMeta,
        error: 'Token do Melhor Envio não configurado.'
      });
    }

    try {
      const bal = await getBalance(config);
      return res.json({
        connected: true,
        env: config.env,
        cart_url: config.cartDashboardUrl,
        balance: bal.balance,
        services,
        default_service_id: config.defaultServiceId,
        default_declared_unit_value: config.defaultDeclaredUnitValue,
        non_commercial: config.nonCommercial,
        sender_ready: !senderError,
        sender_warning: senderError,
        ...blingMeta
      });
    } catch (balErr) {
      return res.json({
        connected: false,
        env: config.env,
        cart_url: config.cartDashboardUrl,
        balance: null,
        services,
        default_service_id: config.defaultServiceId,
        default_declared_unit_value: config.defaultDeclaredUnitValue,
        non_commercial: config.nonCommercial,
        sender_ready: !senderError,
        sender_warning: senderError,
        ...blingMeta,
        error: balErr.message
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao consultar conta Melhor Envio.' });
  }
});

// Testar cotação em tempo real no Melhor Envio (Somente Admin)
router.post('/melhor-envio/test', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  }

  const { cep, weight, height, width, length } = req.body || {};
  const cleanCep = String(cep || '').replace(/\D/g, '');

  if (!cleanCep || cleanCep.length !== 8) {
    return res.status(400).json({ error: 'Informe um CEP de destino válido com 8 dígitos para testar.' });
  }

  try {
    const testPackage = {
      weight: Math.max(0.1, parseFloat(weight) || 0.5),
      height: Math.max(2, parseFloat(height) || 15),
      width: Math.max(11, parseFloat(width) || 15),
      length: Math.max(16, parseFloat(length) || 20)
    };

    const quotes = await quoteFreight({
      destCep: cleanCep,
      packages: [testPackage]
    });

    res.json({
      success: true,
      dest_cep: cleanCep,
      package_tested: testPackage,
      quotes: quotes || []
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao testar cotação no Melhor Envio.' });
  }
});

module.exports = router;
