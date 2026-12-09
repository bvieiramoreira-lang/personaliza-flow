const express = require('express');
const router = express.Router();
const db = require('../database');
const {
  getBlingConfig,
  saveSettingsEntries,
  createOAuthState,
  consumeOAuthState,
  buildAuthorizeUrl,
  exchangeCodeForTokens,
  listNaturezasOperacao,
  buildNfePayload,
  createNfeInBling,
  sendNfeToSefaz,
  getNfeDetails,
  disconnectBling,
  onlyDigits,
  formatNcm
} = require('../services/blingService');

function requireAdmin(req, res, next) {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  }
  next();
}

function maskSecret(val) {
  if (!val) return '';
  if (val.length <= 8) return '••••••••';
  return `${val.slice(0, 4)}••••••${val.slice(-4)}`;
}

function dbGetAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row || null)));
  });
}

function dbAllAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function dbRunAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function resolveCallbackUrl(req) {
  if (process.env.BLING_REDIRECT_URI && process.env.BLING_REDIRECT_URI.trim()) {
    return process.env.BLING_REDIRECT_URI.trim();
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'flow.brindespersonaliza.com.br').split(',')[0].trim();
  return `${proto}://${host}/api/bling/callback`;
}

function escapeHtmlBasic(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 1. Obter configuração e status da conexão Bling (Admin)
router.get('/config', requireAdmin, async (req, res) => {
  try {
    const cfg = await getBlingConfig();
    res.json({
      has_credentials: cfg.hasCredentials,
      is_connected: cfg.isConnected,
      connected_at: cfg.connectedAt,
      token_expires_at: cfg.expiresAt,
      client_id: cfg.clientId,
      client_secret_masked: cfg.clientSecret ? maskSecret(cfg.clientSecret) : '',
      has_client_secret: Boolean(cfg.clientSecret),
      callback_url: resolveCallbackUrl(req),
      natureza_operacao_id: cfg.naturezaOperacaoId,
      natureza_operacao_label: cfg.naturezaOperacaoLabel,
      default_ncm: cfg.defaultNcm,
      default_unit_value: cfg.defaultUnitValue,
      default_origin: cfg.defaultOrigin,
      default_obs: cfg.defaultObs,
      default_frete_por_conta: cfg.defaultFretePorConta,
      auto_emit_before_me_cart: cfg.autoEmitBeforeMeCart
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao carregar configurações do Bling.' });
  }
});

// 2. Salvar credenciais e padrões fiscais do Bling (Admin)
router.put('/config', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const updates = {};

    if (body.client_id !== undefined) {
      updates.bling_client_id = String(body.client_id).trim();
    }
    if (body.client_secret !== undefined) {
      const cleanSecret = String(body.client_secret).trim();
      if (cleanSecret !== '' && !cleanSecret.includes('••••')) {
        updates.bling_client_secret = cleanSecret;
      }
    }
    if (body.natureza_operacao_id !== undefined) {
      updates.bling_natureza_operacao_id = String(body.natureza_operacao_id).trim();
    }
    if (body.natureza_operacao_label !== undefined) {
      updates.bling_natureza_operacao_label = String(body.natureza_operacao_label).trim();
    }
    if (body.default_ncm !== undefined) {
      const rawNcm = String(body.default_ncm).trim();
      updates.bling_default_ncm = rawNcm ? formatNcm(rawNcm) : '3926.90.90';
    }
    if (body.default_unit_value !== undefined) {
      const parsed = parseFloat(String(body.default_unit_value).replace(',', '.'));
      updates.bling_default_unit_value = (!isNaN(parsed) && parsed > 0) ? String(parsed) : '10';
    }
    if (body.default_origin !== undefined) {
      const parsedOrig = parseInt(body.default_origin, 10);
      updates.bling_default_origin = (!isNaN(parsedOrig) && parsedOrig >= 0 && parsedOrig <= 8) ? String(parsedOrig) : '0';
    }
    if (body.default_obs !== undefined) {
      updates.bling_default_obs = String(body.default_obs).trim();
    }
    if (body.default_frete_por_conta !== undefined) {
      const parsedFr = parseInt(body.default_frete_por_conta, 10);
      updates.bling_default_frete_por_conta = [0, 1, 2, 3, 4, 9].includes(parsedFr) ? String(parsedFr) : '0';
    }
    if (body.auto_emit_before_me_cart !== undefined) {
      const val = (body.auto_emit_before_me_cart === false || body.auto_emit_before_me_cart === 0 || body.auto_emit_before_me_cart === '0') ? '0' : '1';
      updates.bling_auto_emit_before_me_cart = val;
    }

    await saveSettingsEntries(updates);
    res.json({ success: true, message: 'Configurações do Bling salvas com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao salvar configurações do Bling.' });
  }
});

// 3. Gerar URL de autorização OAuth 2.0 do Bling (Admin)
router.get('/authorize-url', requireAdmin, async (req, res) => {
  try {
    const cfg = await getBlingConfig();
    if (!cfg.hasCredentials) {
      return res.status(400).json({
        error: 'Salve primeiro o Client ID e o Client Secret do aplicativo Bling antes de conectar.'
      });
    }
    const redirectUri = resolveCallbackUrl(req);
    const state = createOAuthState(redirectUri);
    const authorizeUrl = buildAuthorizeUrl(cfg, redirectUri, state);
    res.json({ authorize_url: authorizeUrl, callback_url: redirectUri });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao gerar link de autorização do Bling.' });
  }
});

// 4. Callback OAuth 2.0 do Bling (Pública — validada via state CSRF)
router.get('/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query || {};

  const renderResultPage = (ok, title, detail) => {
    const color = ok ? '#15803d' : '#b91c1c';
    const bg = ok ? '#ecfdf5' : '#fef2f2';
    const border = ok ? '#86efac' : '#fca5a5';
    return res.status(ok ? 200 : 400).send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtmlBasic(title)} — Personaliza Flow</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; margin: 0; padding: 2rem; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .box { max-width: 480px; width: 100%; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 2rem; box-shadow: 0 10px 30px rgba(15,23,42,0.08); text-align: center; }
    .badge { display: inline-block; background: ${bg}; color: ${color}; border: 1px solid ${border}; padding: 0.35rem 0.9rem; border-radius: 999px; font-weight: 700; font-size: 0.82rem; margin-bottom: 1rem; }
    h1 { margin: 0 0 0.6rem; font-size: 1.25rem; color: #0f172a; }
    p { margin: 0 0 1.4rem; color: #475569; font-size: 0.9rem; line-height: 1.5; }
    a, button { display: inline-block; background: #59338f; color: #fff; text-decoration: none; border: none; padding: 0.65rem 1.3rem; border-radius: 8px; font-weight: 700; font-size: 0.88rem; cursor: pointer; }
  </style>
</head>
<body>
  <div class="box">
    <div class="badge">${ok ? '✓ Integração Bling Ativa' : '✕ Falha na Conexão Bling'}</div>
    <h1>${escapeHtmlBasic(title)}</h1>
    <p>${escapeHtmlBasic(detail)}</p>
    <button onclick="window.close(); window.location.href='/';">Voltar ao Personaliza Flow</button>
  </div>
  <script>
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: 'bling-oauth-result', success: ${ok ? 'true' : 'false'}, message: ${JSON.stringify(detail)} }, '*');
        ${ok ? 'setTimeout(function(){ window.close(); }, 1800);' : ''}
      }
    } catch (e) {}
  </script>
</body>
</html>`);
  };

  if (error) {
    return renderResultPage(false, 'Autorização recusada no Bling', String(error_description || error));
  }
  if (!code || !state) {
    return renderResultPage(false, 'Parâmetros inválidos', 'O Bling não retornou o código de autorização (code) ou state.');
  }

  const stateMeta = consumeOAuthState(String(state));
  if (!stateMeta) {
    return renderResultPage(false, 'Sessão de autorização expirada', 'Feche esta janela e clique novamente em "Conectar com Bling" no painel de Configurações.');
  }

  try {
    await exchangeCodeForTokens(String(code), stateMeta.redirectUri || resolveCallbackUrl(req));
    return renderResultPage(
      true,
      'Bling conectado com sucesso!',
      'Os tokens OAuth foram salvos com renovação automática. Você já pode carregar suas Naturezas de Operação e emitir NF-e de Remessa de Brinde direto das remessas.'
    );
  } catch (err) {
    return renderResultPage(false, 'Não foi possível concluir a conexão com o Bling', err.message || 'Erro ao trocar código OAuth.');
  }
});

// 5. Desconectar conta Bling (Admin)
router.post('/disconnect', requireAdmin, async (req, res) => {
  try {
    await disconnectBling();
    res.json({ success: true, message: 'Conta Bling desconectada com sucesso.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao desconectar Bling.' });
  }
});

// 6. Listar Naturezas de Operação ativas no Bling (Admin)
router.get('/naturezas', requireAdmin, async (req, res) => {
  try {
    const naturezas = await listNaturezasOperacao();
    res.json({ success: true, naturezas });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Erro ao buscar Naturezas de Operação no Bling.' });
  }
});

// 7. Pré-visualização / Rascunho para o Modal Rápido de Conferência de NF-e de uma Remessa (Admin)
router.get('/shipments/:id/preview', requireAdmin, async (req, res) => {
  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID de remessa inválido.' });
  }

  try {
    const cfg = await getBlingConfig();
    const shipment = await dbGetAsync(
      `SELECT s.*,
              c.name AS client_name,
              c.cnpj_cpf AS client_cnpj_cpf,
              c.phone AS client_phone,
              c.email AS client_email
       FROM shipments s
       LEFT JOIN clients c ON s.client_id = c.id
       WHERE s.id = ?`,
      [shipmentId]
    );

    if (!shipment) {
      return res.status(404).json({ error: 'Remessa não encontrada.' });
    }

    const items = await dbAllAsync(
      `SELECT si.*,
              p.code AS product_code,
              p.name AS product_name,
              p.unit_measure,
              p.ncm,
              p.fiscal_unit_value,
              p.fiscal_origin
       FROM shipment_items si
       LEFT JOIN products p ON si.product_id = p.id
       WHERE si.shipment_id = ?`,
      [shipmentId]
    );

    const docDigits = onlyDigits(shipment.recipient_document || shipment.client_cnpj_cpf || '');
    const defaultObsParts = [];
    if (cfg.defaultObs) defaultObsParts.push(cfg.defaultObs);
    if (shipment.code) defaultObsParts.push(`Ref. Remessa Flow: ${shipment.code}`);
    if (shipment.external_order_id) defaultObsParts.push(`Pedido Externo: ${shipment.external_order_id}`);

    const mappedItems = items.map(it => {
      const prodUnitVal = parseFloat(it.fiscal_unit_value);
      const effectiveUnitVal = (!isNaN(prodUnitVal) && prodUnitVal > 0) ? prodUnitVal : cfg.defaultUnitValue;
      const effectiveNcm = (it.ncm && String(it.ncm).trim()) ? formatNcm(it.ncm) : cfg.defaultNcm;
      const prodOrig = parseInt(it.fiscal_origin, 10);
      const effectiveOrigin = (!isNaN(prodOrig) && prodOrig >= 0 && prodOrig <= 8) ? prodOrig : cfg.defaultOrigin;

      return {
        product_id: it.product_id,
        sku: it.product_code || `PROD-${it.product_id}`,
        name: it.product_name || 'Brinde Personalizado',
        unit: (it.unit_measure || 'UN').toUpperCase(),
        quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
        ncm: effectiveNcm,
        has_product_ncm: Boolean(it.ncm && String(it.ncm).trim()),
        unit_value: Number(effectiveUnitVal.toFixed(2)),
        has_product_value: Boolean(!isNaN(prodUnitVal) && prodUnitVal > 0),
        origin: effectiveOrigin
      };
    });

    const warnings = [];
    if (!cfg.isConnected) {
      warnings.push('Bling ainda não está conectado. Conecte em Configurações → Emissão de NF-e (Bling) antes de transmitir.');
    }
    if (!cfg.naturezaOperacaoId) {
      warnings.push('Nenhuma Natureza de Operação padrão selecionada. Escolha uma abaixo ou configure em Configurações.');
    }
    if (docDigits.length !== 11 && docDigits.length !== 14) {
      warnings.push('CPF ou CNPJ do destinatário ausente/inválido — preencha abaixo antes de emitir a NF-e.');
    }
    if (!shipment.dest_neighborhood) {
      warnings.push('Bairro de destino não informado na remessa (usaremos "Centro" se você não preencher).');
    }

    res.json({
      bling_connected: cfg.isConnected,
      natureza_operacao_id: cfg.naturezaOperacaoId,
      natureza_operacao_label: cfg.naturezaOperacaoLabel,
      warnings,
      existing_nf: shipment.bling_nfe_id ? {
        bling_nfe_id: shipment.bling_nfe_id,
        nf_number: shipment.nf_number || '',
        nf_serie: shipment.nf_serie || '',
        nf_key: shipment.nf_key || '',
        nf_url: shipment.nf_url || '',
        nf_xml_url: shipment.nf_xml_url || '',
        nf_status: shipment.nf_status || 'pendente',
        nf_error: shipment.nf_error || '',
        nf_issued_at: shipment.nf_issued_at || ''
      } : null,
      shipment: {
        id: shipment.id,
        code: shipment.code,
        client_name: shipment.client_name || '',
        external_order_id: shipment.external_order_id || '',
        status: shipment.status,
        selected_carrier: shipment.selected_carrier || '',
        selected_service: shipment.selected_service || '',
        total_volumes: shipment.total_volumes || 1,
        total_weight: shipment.total_weight || 0.3
      },
      draft: {
        natureza_operacao_id: cfg.naturezaOperacaoId || '',
        recipient: {
          name: shipment.recipient_name || '',
          document: docDigits,
          ie: '',
          indicador_ie: 9,
          phone: onlyDigits(shipment.recipient_phone || shipment.client_phone || ''),
          email: shipment.recipient_email || shipment.client_email || ''
        },
        address: {
          cep: onlyDigits(shipment.dest_cep || ''),
          street: shipment.dest_address || '',
          number: shipment.dest_number || 'S/N',
          complement: shipment.dest_complement || '',
          neighborhood: shipment.dest_neighborhood || '',
          city: shipment.dest_city || '',
          state: (shipment.dest_state || '').toUpperCase()
        },
        transport: {
          frete_por_conta: cfg.defaultFretePorConta,
          carrier_name: shipment.selected_carrier || '',
          total_volumes: shipment.total_volumes || 1,
          total_weight: shipment.total_weight || 0.3
        },
        items: mappedItems,
        observations: defaultObsParts.join(' | ')
      }
    });
  } catch (err) {
    console.error('Erro em GET /api/bling/shipments/:id/preview:', err);
    res.status(500).json({ error: err.message || 'Erro ao preparar conferência da NF-e.' });
  }
});

// 8. Criar (e opcionalmente transmitir na SEFAZ) NF-e de Remessa de Brinde no Bling (Admin)
router.post('/shipments/:id/emit', requireAdmin, async (req, res) => {
  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID de remessa inválido.' });
  }

  const body = req.body || {};
  const transmitToSefaz = body.transmit !== false;
  const saveBackToRecords = body.save_back !== false;
  const forceNew = Boolean(body.force_new);

  try {
    const cfg = await getBlingConfig();
    if (!cfg.isConnected) {
      return res.status(400).json({ error: 'Bling não conectado. Conecte em Configurações → Emissão de NF-e (Bling).' });
    }

    const shipment = await dbGetAsync('SELECT * FROM shipments WHERE id = ?', [shipmentId]);
    if (!shipment) {
      return res.status(404).json({ error: 'Remessa não encontrada.' });
    }

    if (shipment.bling_nfe_id && shipment.nf_status === 'autorizada' && !forceNew) {
      return res.status(400).json({
        error: `Esta remessa já possui NF-e autorizada (#${shipment.nf_number || shipment.bling_nfe_id}).`
      });
    }

    const naturezaId = String(body.natureza_operacao_id || cfg.naturezaOperacaoId || '').trim();
    if (!naturezaId) {
      return res.status(400).json({
        error: 'Selecione a Natureza de Operação (ex: Remessa de Brinde) antes de emitir a NF-e.'
      });
    }

    const recipient = body.recipient || {};
    const address = body.address || {};
    const transport = body.transport || {};
    const items = Array.isArray(body.items) ? body.items : [];

    const docDigits = onlyDigits(recipient.document);
    if (docDigits.length !== 11 && docDigits.length !== 14) {
      return res.status(400).json({ error: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para o destinatário.' });
    }
    if (!recipient.name || !String(recipient.name).trim()) {
      return res.status(400).json({ error: 'Informe o nome ou razão social do destinatário.' });
    }
    const cepDigits = onlyDigits(address.cep);
    if (cepDigits.length !== 8 || !address.street || !address.city || !address.state) {
      return res.status(400).json({ error: 'Endereço completo do destinatário (CEP, rua, cidade e UF) é obrigatório.' });
    }
    if (items.length === 0) {
      return res.status(400).json({ error: 'A NF-e precisa conter ao menos 1 item.' });
    }

    for (const it of items) {
      const ncmDigits = onlyDigits(it.ncm);
      if (ncmDigits.length !== 8) {
        return res.status(400).json({ error: `NCM inválido no item "${it.name || it.sku}". Informe 8 dígitos (ex: 3926.90.90).` });
      }
      const val = parseFloat(it.unit_value);
      if (isNaN(val) || val <= 0) {
        return res.status(400).json({ error: `Valor unitário inválido no item "${it.name || it.sku}".` });
      }
    }

    // Opcionalmente salvar dados corrigidos de volta na remessa e nos produtos para as próximas emissões
    if (saveBackToRecords) {
      await dbRunAsync(
        `UPDATE shipments
         SET recipient_name = ?,
             recipient_document = ?,
             recipient_phone = ?,
             recipient_email = ?,
             dest_cep = ?,
             dest_address = ?,
             dest_number = ?,
             dest_complement = ?,
             dest_neighborhood = ?,
             dest_city = ?,
             dest_state = ?
         WHERE id = ?`,
        [
          String(recipient.name).trim(),
          docDigits,
          onlyDigits(recipient.phone) || shipment.recipient_phone || null,
          String(recipient.email || '').trim() || shipment.recipient_email || null,
          cepDigits,
          String(address.street).trim(),
          String(address.number || 'S/N').trim(),
          String(address.complement || '').trim(),
          String(address.neighborhood || '').trim(),
          String(address.city).trim(),
          String(address.state).trim().toUpperCase().slice(0, 2),
          shipmentId
        ]
      );

      for (const it of items) {
        if (it.product_id) {
          await dbRunAsync(
            `UPDATE products SET ncm = ?, fiscal_unit_value = ?, fiscal_origin = ? WHERE id = ?`,
            [
              formatNcm(it.ncm),
              parseFloat(it.unit_value) || 0,
              parseInt(it.origin, 10) || 0,
              parseInt(it.product_id, 10)
            ]
          );
        }
      }
    }

    // 1. Criar NF-e no Bling
    const nfePayload = buildNfePayload({
      naturezaOperacaoId: naturezaId,
      recipient: {
        name: recipient.name,
        document: docDigits,
        ie: recipient.ie,
        indicadorIe: recipient.indicador_ie,
        phone: recipient.phone,
        email: recipient.email
      },
      address: {
        cep: cepDigits,
        street: address.street,
        number: address.number,
        complement: address.complement,
        neighborhood: address.neighborhood,
        city: address.city,
        state: address.state
      },
      items,
      transport: {
        fretePorConta: transport.frete_por_conta,
        carrierName: transport.carrier_name,
        totalVolumes: transport.total_volumes || shipment.total_volumes || 1,
        totalWeight: transport.total_weight || shipment.total_weight || 0.3
      },
      observations: body.observations || ''
    });

    const created = await createNfeInBling(nfePayload);
    const blingNfeId = created.id;
    if (!blingNfeId) {
      throw new Error('O Bling criou a NF-e, mas não retornou o ID do documento.');
    }

    let sendError = null;
    if (transmitToSefaz) {
      try {
        await sendNfeToSefaz(blingNfeId, { enviarEmail: Boolean(body.send_email) });
      } catch (sErr) {
        sendError = sErr.message || 'NF-e criada no Bling, mas houve retorno ao transmitir para a SEFAZ.';
      }
    }

    // 2. Consultar detalhes atualizados (número, série, chave 44 dígitos, link DANFE e XML)
    let finalSummary = created;
    try {
      finalSummary = await getNfeDetails(blingNfeId);
    } catch (_) {}

    const effectiveStatus = sendError && finalSummary.status !== 'autorizada'
      ? (finalSummary.status === 'rejeitada' ? 'rejeitada' : 'pendente')
      : finalSummary.status;

    await dbRunAsync(
      `UPDATE shipments
       SET bling_nfe_id = ?,
           nf_number = ?,
           nf_serie = ?,
           nf_key = ?,
           nf_url = COALESCE(NULLIF(?, ''), nf_url),
           nf_xml_url = COALESCE(NULLIF(?, ''), nf_xml_url),
           nf_status = ?,
           nf_error = ?,
           nf_issued_at = COALESCE(nf_issued_at, CURRENT_TIMESTAMP)
       WHERE id = ?`,
      [
        blingNfeId,
        finalSummary.numero || created.numero || null,
        finalSummary.serie || created.serie || null,
        finalSummary.chaveAcesso || null,
        finalSummary.linkDanfe || '',
        finalSummary.linkXml || '',
        effectiveStatus,
        sendError ? sendError.slice(0, 600) : null,
        shipmentId
      ]
    );

    const statusMessage = transmitToSefaz
      ? (sendError
        ? `NF-e criada no Bling (#${finalSummary.numero || blingNfeId}), mas houve aviso na transmissão SEFAZ: ${sendError}`
        : (effectiveStatus === 'autorizada'
          ? `NF-e #${finalSummary.numero || blingNfeId} autorizada pela SEFAZ com sucesso! Chave e DANFE salvos na remessa.`
          : `NF-e #${finalSummary.numero || blingNfeId} enviada para a SEFAZ (${finalSummary.statusLabel}). Clique em "Atualizar Status NF" em alguns segundos para baixar o DANFE.`))
      : `Rascunho de NF-e #${finalSummary.numero || blingNfeId} criado no Bling com sucesso!`;

    res.json({
      success: !sendError || effectiveStatus === 'autorizada',
      partial_warning: sendError || null,
      message: statusMessage,
      nf: {
        bling_nfe_id: blingNfeId,
        nf_number: finalSummary.numero || created.numero || '',
        nf_serie: finalSummary.serie || created.serie || '',
        nf_key: finalSummary.chaveAcesso || '',
        nf_url: finalSummary.linkDanfe || '',
        nf_xml_url: finalSummary.linkXml || '',
        nf_status: effectiveStatus,
        nf_status_label: finalSummary.statusLabel
      }
    });
  } catch (err) {
    console.error('Erro em POST /api/bling/shipments/:id/emit:', err);
    await dbRunAsync(
      `UPDATE shipments SET nf_error = ? WHERE id = ?`,
      [String(err.message || 'Erro ao emitir NF-e').slice(0, 600), shipmentId]
    ).catch(() => {});
    res.status(400).json({ error: err.message || 'Erro ao emitir NF-e no Bling.' });
  }
});

// 9. Transmitir para a SEFAZ uma NF-e já criada como rascunho/pendente no Bling (Admin)
router.post('/shipments/:id/send-sefaz', requireAdmin, async (req, res) => {
  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID de remessa inválido.' });
  }

  try {
    const shipment = await dbGetAsync('SELECT * FROM shipments WHERE id = ?', [shipmentId]);
    if (!shipment || !shipment.bling_nfe_id) {
      return res.status(404).json({ error: 'Esta remessa ainda não possui NF-e vinculada no Bling.' });
    }

    let sendError = null;
    try {
      await sendNfeToSefaz(shipment.bling_nfe_id, { enviarEmail: Boolean(req.body && req.body.send_email) });
    } catch (sErr) {
      sendError = sErr.message;
    }

    const details = await getNfeDetails(shipment.bling_nfe_id);
    await dbRunAsync(
      `UPDATE shipments
       SET nf_number = COALESCE(NULLIF(?, ''), nf_number),
           nf_serie = COALESCE(NULLIF(?, ''), nf_serie),
           nf_key = COALESCE(NULLIF(?, ''), nf_key),
           nf_url = COALESCE(NULLIF(?, ''), nf_url),
           nf_xml_url = COALESCE(NULLIF(?, ''), nf_xml_url),
           nf_status = ?,
           nf_error = ?
       WHERE id = ?`,
      [
        details.numero || '',
        details.serie || '',
        details.chaveAcesso || '',
        details.linkDanfe || '',
        details.linkXml || '',
        details.status,
        sendError ? sendError.slice(0, 600) : null,
        shipmentId
      ]
    );

    if (sendError && details.status !== 'autorizada') {
      return res.status(400).json({
        error: sendError,
        nf: {
          bling_nfe_id: shipment.bling_nfe_id,
          nf_number: details.numero,
          nf_serie: details.serie,
          nf_key: details.chaveAcesso,
          nf_url: details.linkDanfe,
          nf_xml_url: details.linkXml,
          nf_status: details.status,
          nf_status_label: details.statusLabel
        }
      });
    }

    res.json({
      success: true,
      message: details.status === 'autorizada'
        ? `NF-e #${details.numero || shipment.bling_nfe_id} autorizada pela SEFAZ!`
        : `NF-e enviada para a SEFAZ (${details.statusLabel}).`,
      nf: {
        bling_nfe_id: shipment.bling_nfe_id,
        nf_number: details.numero,
        nf_serie: details.serie,
        nf_key: details.chaveAcesso,
        nf_url: details.linkDanfe,
        nf_xml_url: details.linkXml,
        nf_status: details.status,
        nf_status_label: details.statusLabel
      }
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Erro ao transmitir NF-e para a SEFAZ.' });
  }
});

// 10. Sincronizar status, chave de 44 dígitos e link do DANFE/XML de uma NF-e no Bling (Admin)
router.post('/shipments/:id/sync', requireAdmin, async (req, res) => {
  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID de remessa inválido.' });
  }

  try {
    const shipment = await dbGetAsync('SELECT * FROM shipments WHERE id = ?', [shipmentId]);
    if (!shipment || !shipment.bling_nfe_id) {
      return res.status(404).json({ error: 'Esta remessa não possui NF-e vinculada ao Bling.' });
    }

    const details = await getNfeDetails(shipment.bling_nfe_id);
    await dbRunAsync(
      `UPDATE shipments
       SET nf_number = COALESCE(NULLIF(?, ''), nf_number),
           nf_serie = COALESCE(NULLIF(?, ''), nf_serie),
           nf_key = COALESCE(NULLIF(?, ''), nf_key),
           nf_url = COALESCE(NULLIF(?, ''), nf_url),
           nf_xml_url = COALESCE(NULLIF(?, ''), nf_xml_url),
           nf_status = ?,
           nf_error = CASE WHEN ? = 'autorizada' THEN NULL ELSE nf_error END
       WHERE id = ?`,
      [
        details.numero || '',
        details.serie || '',
        details.chaveAcesso || '',
        details.linkDanfe || '',
        details.linkXml || '',
        details.status,
        details.status,
        shipmentId
      ]
    );

    res.json({
      success: true,
      message: `Status da NF-e sincronizado: ${details.statusLabel}.`,
      nf: {
        bling_nfe_id: shipment.bling_nfe_id,
        nf_number: details.numero || shipment.nf_number || '',
        nf_serie: details.serie || shipment.nf_serie || '',
        nf_key: details.chaveAcesso || shipment.nf_key || '',
        nf_url: details.linkDanfe || shipment.nf_url || '',
        nf_xml_url: details.linkXml || shipment.nf_xml_url || '',
        nf_status: details.status,
        nf_status_label: details.statusLabel
      }
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Erro ao consultar NF-e no Bling.' });
  }
});

// 11. Limpar anexos/dados de NF errada nas remessas aprovadas de um cliente (pulando "em_aberto", "draft" e "cancelado")
router.post('/shipments/clear-nf', requireAdmin, async (req, res) => {
  const { client_id, shipment_ids, dry_run = false } = req.body || {};
  const parsedClientId = client_id ? parseInt(client_id, 10) : null;
  const ids = Array.isArray(shipment_ids)
    ? [...new Set(shipment_ids.map(id => parseInt(id, 10)).filter(n => !isNaN(n) && n > 0))]
    : [];

  if (!parsedClientId && ids.length === 0) {
    return res.status(400).json({ error: 'Selecione um cliente (ex: Banlek) ou remessas específicas antes de limpar as NFs.' });
  }

  try {
    const hasNfSql = `(
      (nf_url IS NOT NULL AND nf_url != '') OR
      (nf_number IS NOT NULL AND nf_number != '') OR
      (nf_key IS NOT NULL AND nf_key != '') OR
      (bling_nfe_id IS NOT NULL AND bling_nfe_id != '') OR
      (nf_status IS NOT NULL AND nf_status != '') OR
      (nf_error IS NOT NULL AND nf_error != '')
    )`;

    let whereSql = `status NOT IN ('draft', 'em_aberto', 'cancelado') AND ${hasNfSql}`;
    const params = [];

    if (ids.length > 0) {
      whereSql += ` AND id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    } else {
      whereSql += ` AND (client_id = ? OR parent_client_id = ?)`;
      params.push(parsedClientId, parsedClientId);
    }

    const targets = await dbAllAsync(
      `SELECT id, code, status, nf_number, nf_url FROM shipments WHERE ${whereSql} ORDER BY id DESC`,
      params
    );

    // Contar quantas remessas em aberto/aprovação do mesmo escopo estão sendo preservadas
    let openWhereSql = `status IN ('draft', 'em_aberto')`;
    const openParams = [];
    if (ids.length > 0) {
      openWhereSql += ` AND id IN (${ids.map(() => '?').join(',')})`;
      openParams.push(...ids);
    } else {
      openWhereSql += ` AND (client_id = ? OR parent_client_id = ?)`;
      openParams.push(parsedClientId, parsedClientId);
    }
    const openRow = await dbGetAsync(`SELECT COUNT(*) AS cnt FROM shipments WHERE ${openWhereSql}`, openParams);
    const skippedOpen = openRow ? Number(openRow.cnt || 0) : 0;

    if (dry_run) {
      return res.json({
        success: true,
        dry_run: true,
        count: targets.length,
        skipped_open: skippedOpen,
        sample_codes: targets.slice(0, 8).map(t => t.code)
      });
    }

    if (targets.length === 0) {
      return res.json({
        success: true,
        cleared: 0,
        skipped_open: skippedOpen,
        message: 'Nenhuma remessa aprovada com NF anexada foi encontrada para limpar.'
      });
    }

    const targetIds = targets.map(t => t.id);
    const updateRes = await dbRunAsync(
      `UPDATE shipments
       SET nf_url = NULL,
           nf_number = NULL,
           nf_serie = NULL,
           nf_key = NULL,
           nf_xml_url = NULL,
           nf_status = NULL,
           bling_nfe_id = NULL,
           nf_error = NULL,
           nf_issued_at = NULL
       WHERE id IN (${targetIds.map(() => '?').join(',')})`,
      targetIds
    );

    res.json({
      success: true,
      cleared: updateRes.changes || targetIds.length,
      skipped_open: skippedOpen,
      message: `Anexos/dados de NF removidos de ${updateRes.changes || targetIds.length} remessa(s) aprovada(s) (${skippedOpen} em aprovação preservada(s)).`
    });
  } catch (err) {
    console.error('Erro em POST /api/bling/shipments/clear-nf:', err);
    res.status(500).json({ error: err.message || 'Erro ao limpar NFs das remessas.' });
  }
});

function sleepMs(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Helper idempotente para emissão automática de NF-e de Remessa de Brinde (ex: antes do Carrinho Melhor Envio)
async function emitShipmentNfeAuto(shipmentId, options = {}) {
  const cfg = await getBlingConfig();
  if (!cfg.isConnected) {
    return { ok: false, error: 'Bling não conectado. Conecte em Configurações → Bling.' };
  }
  if (!cfg.naturezaOperacaoId) {
    return { ok: false, error: 'Natureza de Operação padrão (Remessa de Brinde) não configurada em Configurações → Bling.' };
  }

  const shipment = await dbGetAsync(
    `SELECT s.*,
            c.name AS client_name,
            c.cnpj_cpf AS client_cnpj_cpf,
            c.phone AS client_phone,
            c.email AS client_email
     FROM shipments s
     LEFT JOIN clients c ON s.client_id = c.id
     WHERE s.id = ?`,
    [shipmentId]
  );

  if (!shipment) {
    return { ok: false, error: 'Remessa não encontrada.' };
  }

  const existingKey = onlyDigits(shipment.nf_key || '');
  const existingStatus = String(shipment.nf_status || '').toLowerCase();
  if (existingKey.length === 44 && existingStatus === 'autorizada') {
    return {
      ok: true,
      reused: true,
      bling_nfe_id: shipment.bling_nfe_id,
      nf_number: shipment.nf_number || '',
      nf_key: existingKey,
      nf_url: shipment.nf_url || '',
      nf_xml_url: shipment.nf_xml_url || '',
      nf_status: 'autorizada'
    };
  }

  // Se já existe uma NF pendente/processando no Bling, tenta sincronizar / retransmitir antes de criar outra
  if (shipment.bling_nfe_id && ['pendente', 'processando'].includes(existingStatus)) {
    try {
      let details = await getNfeDetails(shipment.bling_nfe_id);
      if (details.status === 'pendente') {
        try {
          await sendNfeToSefaz(shipment.bling_nfe_id);
          await sleepMs(1200);
          details = await getNfeDetails(shipment.bling_nfe_id);
        } catch (sErr) {
          await dbRunAsync(`UPDATE shipments SET nf_error = ? WHERE id = ?`, [String(sErr.message).slice(0, 600), shipmentId]);
          return { ok: false, error: `NF-e #${details.numero || shipment.bling_nfe_id}: ${sErr.message}` };
        }
      }
      const keyDigits = onlyDigits(details.chaveAcesso || '');
      await dbRunAsync(
        `UPDATE shipments
         SET nf_number = COALESCE(NULLIF(?, ''), nf_number),
             nf_serie = COALESCE(NULLIF(?, ''), nf_serie),
             nf_key = COALESCE(NULLIF(?, ''), nf_key),
             nf_url = COALESCE(NULLIF(?, ''), nf_url),
             nf_xml_url = COALESCE(NULLIF(?, ''), nf_xml_url),
             nf_status = ?,
             nf_error = CASE WHEN ? = 'autorizada' THEN NULL ELSE nf_error END
         WHERE id = ?`,
        [details.numero || '', details.serie || '', keyDigits || '', details.linkDanfe || '', details.linkXml || '', details.status, details.status, shipmentId]
      );
      if (keyDigits.length === 44 && details.status === 'autorizada') {
        return {
          ok: true,
          reused: true,
          bling_nfe_id: shipment.bling_nfe_id,
          nf_number: details.numero || shipment.nf_number || '',
          nf_key: keyDigits,
          nf_url: details.linkDanfe || shipment.nf_url || '',
          nf_xml_url: details.linkXml || shipment.nf_xml_url || '',
          nf_status: 'autorizada'
        };
      }
    } catch (_) {
      // Se falhar consulta da nota antiga, segue para validação/nova tentativa se rejeitada
    }
  }

  const docDigits = onlyDigits(shipment.recipient_document || shipment.client_cnpj_cpf || '');
  if (docDigits.length !== 11 && docDigits.length !== 14) {
    const msg = 'CPF/CNPJ do destinatário ausente ou inválido para emitir NF-e (corrija clicando em "Emitir NF").';
    await dbRunAsync(`UPDATE shipments SET nf_error = ? WHERE id = ?`, [msg, shipmentId]);
    return { ok: false, error: msg };
  }

  const cepDigits = onlyDigits(shipment.dest_cep || '');
  if (cepDigits.length !== 8 || !shipment.dest_address || !shipment.dest_city || !shipment.dest_state) {
    const msg = 'Endereço de destino incompleto para emitir NF-e (CEP, rua, cidade e UF são obrigatórios).';
    await dbRunAsync(`UPDATE shipments SET nf_error = ? WHERE id = ?`, [msg, shipmentId]);
    return { ok: false, error: msg };
  }

  const items = await dbAllAsync(
    `SELECT si.*,
            p.code AS product_code,
            p.name AS product_name,
            p.unit_measure,
            p.ncm,
            p.fiscal_unit_value,
            p.fiscal_origin
     FROM shipment_items si
     LEFT JOIN products p ON si.product_id = p.id
     WHERE si.shipment_id = ?`,
    [shipmentId]
  );

  if (!items || items.length === 0) {
    const msg = 'Remessa sem itens cadastrados para gerar NF-e.';
    await dbRunAsync(`UPDATE shipments SET nf_error = ? WHERE id = ?`, [msg, shipmentId]);
    return { ok: false, error: msg };
  }

  const defaultNcmDigits = onlyDigits(cfg.defaultNcm || '39269090');
  const fallbackNcm = defaultNcmDigits.length === 8 ? formatNcm(defaultNcmDigits) : '3926.90.90';
  const fallbackUnitVal = (options.unitaryFallbackValue && Number(options.unitaryFallbackValue) > 0)
    ? Number(options.unitaryFallbackValue)
    : (cfg.defaultUnitValue || 10.0);

  const mappedItems = items.map(it => {
    const prodNcmDigits = onlyDigits(it.ncm || '');
    const prodUnitVal = parseFloat(it.fiscal_unit_value);
    const prodOrig = parseInt(it.fiscal_origin, 10);
    return {
      sku: it.product_code || `PROD-${it.product_id}`,
      name: it.product_name || 'Brinde Personalizado',
      unit: (it.unit_measure || 'UN').toUpperCase(),
      quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
      ncm: prodNcmDigits.length === 8 ? formatNcm(prodNcmDigits) : fallbackNcm,
      unit_value: (!isNaN(prodUnitVal) && prodUnitVal > 0) ? prodUnitVal : fallbackUnitVal,
      origin: (!isNaN(prodOrig) && prodOrig >= 0 && prodOrig <= 8) ? prodOrig : cfg.defaultOrigin
    };
  });

  const obsParts = [];
  if (cfg.defaultObs) obsParts.push(cfg.defaultObs);
  if (shipment.code) obsParts.push(`Ref. Remessa Flow: ${shipment.code}`);
  if (shipment.external_order_id) obsParts.push(`Pedido Externo: ${shipment.external_order_id}`);

  const nfePayload = buildNfePayload({
    naturezaOperacaoId: cfg.naturezaOperacaoId,
    recipient: {
      name: shipment.recipient_name || 'Destinatário',
      document: docDigits,
      indicadorIe: 9,
      ie: '',
      phone: onlyDigits(shipment.recipient_phone || shipment.client_phone || ''),
      email: shipment.recipient_email || shipment.client_email || ''
    },
    address: {
      cep: cepDigits,
      street: shipment.dest_address,
      number: shipment.dest_number || 'S/N',
      complement: shipment.dest_complement || '',
      neighborhood: shipment.dest_neighborhood || 'Centro',
      city: shipment.dest_city,
      state: shipment.dest_state
    },
    items: mappedItems,
    transport: {
      fretePorConta: cfg.defaultFretePorConta,
      carrierName: shipment.selected_carrier || '',
      totalVolumes: shipment.total_volumes || 1,
      totalWeight: shipment.total_weight || 0.3
    },
    observations: obsParts.join(' | ')
  });

  try {
    const created = await createNfeInBling(nfePayload);
    const blingNfeId = created.id;
    if (!blingNfeId) {
      throw new Error('O Bling não retornou o ID da NF-e criada.');
    }

    let sendError = null;
    try {
      await sendNfeToSefaz(blingNfeId);
    } catch (sErr) {
      sendError = sErr.message || 'Erro ao transmitir NF-e para a SEFAZ.';
    }

    let details = created;
    try {
      details = await getNfeDetails(blingNfeId);
      if ((!onlyDigits(details.chaveAcesso) || !details.linkDanfe) && !sendError) {
        await sleepMs(1300);
        details = await getNfeDetails(blingNfeId);
      }
    } catch (_) {}

    const keyDigits = onlyDigits(details.chaveAcesso || '');
    const effectiveStatus = sendError && details.status !== 'autorizada'
      ? (details.status === 'rejeitada' ? 'rejeitada' : 'pendente')
      : details.status;

    await dbRunAsync(
      `UPDATE shipments
       SET bling_nfe_id = ?,
           nf_number = ?,
           nf_serie = ?,
           nf_key = ?,
           nf_url = COALESCE(NULLIF(?, ''), nf_url),
           nf_xml_url = COALESCE(NULLIF(?, ''), nf_xml_url),
           nf_status = ?,
           nf_error = ?,
           nf_issued_at = COALESCE(nf_issued_at, CURRENT_TIMESTAMP)
       WHERE id = ?`,
      [
        blingNfeId,
        details.numero || created.numero || null,
        details.serie || created.serie || null,
        keyDigits.length === 44 ? keyDigits : (details.chaveAcesso || null),
        details.linkDanfe || '',
        details.linkXml || '',
        effectiveStatus,
        sendError ? sendError.slice(0, 600) : null,
        shipmentId
      ]
    );

    if (sendError && effectiveStatus !== 'autorizada') {
      return {
        ok: false,
        bling_nfe_id: blingNfeId,
        nf_number: details.numero || created.numero || '',
        nf_status: effectiveStatus,
        error: `NF-e #${details.numero || blingNfeId} criada no Bling, mas a SEFAZ retornou erro: ${sendError}`
      };
    }

    if (keyDigits.length !== 44) {
      return {
        ok: false,
        bling_nfe_id: blingNfeId,
        nf_number: details.numero || created.numero || '',
        nf_status: effectiveStatus,
        error: `NF-e #${details.numero || blingNfeId} enviada (${details.statusLabel}), aguardando retorno da chave de 44 dígitos pela SEFAZ. Clique em "Atualizar Status NF" e tente reenviar ao Carrinho ME.`
      };
    }

    return {
      ok: true,
      reused: false,
      bling_nfe_id: blingNfeId,
      nf_number: details.numero || created.numero || '',
      nf_key: keyDigits,
      nf_url: details.linkDanfe || '',
      nf_xml_url: details.linkXml || '',
      nf_status: effectiveStatus
    };
  } catch (err) {
    const errMsg = err.message || 'Erro ao emitir NF-e automática no Bling.';
    await dbRunAsync(`UPDATE shipments SET nf_error = ? WHERE id = ?`, [errMsg.slice(0, 600), shipmentId]).catch(() => {});
    return { ok: false, error: errMsg };
  }
}

module.exports = router;
module.exports.emitShipmentNfeAuto = emitShipmentNfeAuto;
