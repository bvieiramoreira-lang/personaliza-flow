const express = require('express');
const router = express.Router();
const db = require('../database');
const { calculatePackages } = require('../services/packagingEngine');
const { quoteFreight, calculateFinalFreightPrice } = require('../services/freightService');
const { dispatchClientWebhook } = require('./integrations');
const { emitShipmentNfeAuto } = require('./bling');
const { getBlingConfig } = require('../services/blingService');
const {
  getMelhorEnvioConfig,
  validateSenderConfig,
  addShipmentToCart,
  checkoutOrders,
  generateLabels,
  printLabels,
  trackOrders,
  getOrderDetails,
  cancelOrderInMelhorEnvio
} = require('../services/melhorEnvioService');

function getShipmentSessionId(req) {
  if (req.clientId) return `cart_client_${req.clientId}`;
  if (req.user && req.user.id) return `cart_client_${req.user.id}`;
  return 'default_session';
}

// 1. Calcular volumes/embalagens físicas para os itens do carrinho ou lista fornecida
router.post('/calculate-packages', (req, res) => {
  const sessionId = getShipmentSessionId(req);
  // Buscar itens do carrinho do banco de dados
  const query = `
    SELECT 
      c.quantity,
      p.id, p.code, p.name, p.unit_weight, p.unit_height, p.unit_width, p.unit_length,
      pr.max_qty_per_box, pr.box_weight, pr.box_height, pr.box_width, pr.box_length
    FROM cart_items c
    JOIN products p ON c.product_id = p.id
    LEFT JOIN packaging_rules pr ON p.id = pr.product_id
    WHERE c.session_id = ?
  `;

  db.all(query, [sessionId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows || rows.length === 0) {
      return res.status(400).json({ error: 'O carrinho de envio está vazio.' });
    }

    const itemsWithRules = rows.map(r => ({
      product: {
        id: r.id,
        code: r.code,
        name: r.name,
        unit_weight: r.unit_weight,
        unit_height: r.unit_height,
        unit_width: r.unit_width,
        unit_length: r.unit_length
      },
      rule: {
        max_qty_per_box: r.max_qty_per_box || 1,
        box_weight: r.box_weight || 0.2,
        box_height: r.box_height || 10,
        box_width: r.box_width || 10,
        box_length: r.box_length || 10
      },
      quantity: r.quantity
    }));

    const result = calculatePackages(itemsWithRules);
    res.json(result);
  });
});

// 2. Realizar Cotação de Frete (com margem de lucro e valor fixo aplicados)
router.post('/quote', async (req, res) => {
  const { dest_cep, packages, markup_percent, fixed_fee } = req.body;

  if (!dest_cep) {
    return res.status(400).json({ error: 'CEP de destino é obrigatório para cotar frete.' });
  }

  // Buscar CEP de origem, margem (%) e taxa fixa (R$) das configurações se não passados
  db.all("SELECT key, value FROM settings WHERE key IN ('origin_cep', 'default_markup_percent', 'default_fixed_fee')", async (err, settingsRows) => {
    if (err) return res.status(500).json({ error: err.message });

    const settingsMap = {};
    settingsRows.forEach(row => { settingsMap[row.key] = row.value; });

    const originCep = settingsMap.origin_cep || '80000000';
    const parsedDefaultMarkup = parseFloat(settingsMap.default_markup_percent);
    const effectiveMarkup = markup_percent !== undefined && markup_percent !== null && !isNaN(parseFloat(markup_percent))
      ? Math.max(0, parseFloat(markup_percent))
      : (isNaN(parsedDefaultMarkup) ? 10.0 : Math.max(0, parsedDefaultMarkup));
    const parsedDefaultFixed = parseFloat(settingsMap.default_fixed_fee);
    const effectiveFixedFee = fixed_fee !== undefined && fixed_fee !== null && !isNaN(parseFloat(fixed_fee))
      ? Math.max(0, parseFloat(fixed_fee))
      : (isNaN(parsedDefaultFixed) ? 0 : Math.max(0, parsedDefaultFixed));

    let packagesToQuote = packages;

    // Se pacotes não foram passados no payload, calcula automaticamente a partir do carrinho
    if (!packagesToQuote || !Array.isArray(packagesToQuote) || packagesToQuote.length === 0) {
      try {
        const sessionId = getShipmentSessionId(req);
        const rows = await new Promise((resolve, reject) => {
          const query = `
            SELECT 
              c.quantity,
              p.id, p.code, p.name, p.unit_weight, p.unit_height, p.unit_width, p.unit_length,
              pr.max_qty_per_box, pr.box_weight, pr.box_height, pr.box_width, pr.box_length
            FROM cart_items c
            JOIN products p ON c.product_id = p.id
            LEFT JOIN packaging_rules pr ON p.id = pr.product_id
            WHERE c.session_id = ?
          `;
          db.all(query, [sessionId], (err, r) => err ? reject(err) : resolve(r));
        });

        if (!rows || rows.length === 0) {
          return res.status(400).json({ error: 'Sem itens no carrinho para cotar.' });
        }

        const itemsWithRules = rows.map(r => ({
          product: {
            id: r.id,
            code: r.code,
            name: r.name,
            unit_weight: r.unit_weight,
            unit_height: r.unit_height,
            unit_width: r.unit_width,
            unit_length: r.unit_length
          },
          rule: {
            max_qty_per_box: r.max_qty_per_box || 1,
            box_weight: r.box_weight || 0.2,
            box_height: r.box_height || 10,
            box_width: r.box_width || 10,
            box_length: r.box_length || 10
          },
          quantity: r.quantity
        }));

        const calc = calculatePackages(itemsWithRules);
        packagesToQuote = calc.packages;
      } catch (calcErr) {
        return res.status(500).json({ error: calcErr.message });
      }
    }

    try {
      const quotes = await quoteFreight({
        originCep,
        destCep: dest_cep,
        packages: packagesToQuote,
        markupPercent: effectiveMarkup,
        fixedFee: effectiveFixedFee
      });

      res.json({
        origin_cep: originCep,
        dest_cep: dest_cep,
        packages: packagesToQuote,
        total_volumes: packagesToQuote.length,
        total_weight: parseFloat(packagesToQuote.reduce((a, b) => a + b.weight, 0).toFixed(3)),
        quotes
      });
    } catch (quoteErr) {
      res.status(500).json({ error: quoteErr.message });
    }
  });
});

// 3. Salvar Solicitação de Envio (Criar Ordem de Envio)
router.post('/', (req, res) => {
  const {
    type,
    recipient_name,
    dest_cep,
    dest_address,
    dest_city,
    dest_state,
    dest_number,
    dest_complement,
    selected_carrier,
    selected_service,
    quoted_freight_cost,
    markup_percent,
    fixed_fee,
    final_freight_price,
    delivery_days,
    packages,
    cart_items,
    client_id,
    billing_client_id,
    billing_cnpj,
    billing_name
  } = req.body;

  const sessionId = getShipmentSessionId(req);
  let targetClientId = req.isClient ? req.clientId : (client_id || req.headers['x-target-client-id'] || null);
  const parentClientId = req.isClient ? (req.parentClientId || null) : null;

  if (!dest_cep) {
    return res.status(400).json({ error: 'CEP de destino é obrigatório.' });
  }

  const code = 'FLOW-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();

  const insertShipment = `
    INSERT INTO shipments (
      client_id, parent_client_id, billing_client_id, billing_cnpj, billing_name,
      code, type, recipient_name, dest_cep, dest_address, dest_city, dest_state,
      dest_number, dest_complement, total_weight, total_volumes, selected_carrier,
      selected_service, quoted_freight_cost, markup_percent, fixed_fee, final_freight_price,
      delivery_days, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const totalWeight = packages ? packages.reduce((acc, p) => acc + p.weight, 0) : 0;
  const totalVolumes = packages ? packages.length : 0;

  const executeShipmentInsert = (effectiveClientId) => {
    db.run(
      insertShipment,
      [
        effectiveClientId,
        parentClientId,
        billing_client_id || effectiveClientId,
        billing_cnpj || null,
        billing_name || null,
        code,
        type || 'coletivo',
        recipient_name || '',
        dest_cep,
        dest_address || '',
        dest_city || '',
        dest_state || '',
        dest_number || '',
        dest_complement || '',
        totalWeight,
        totalVolumes,
        selected_carrier || '',
        selected_service || '',
        quoted_freight_cost || 0,
        markup_percent !== undefined ? markup_percent : 10.0,
        fixed_fee || 0,
        final_freight_price || 0,
        delivery_days || 0,
        'em_aberto'
      ],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        const shipmentId = this.lastID;

      // Salvar Pacotes e Itens com garantia de conclusão antes de responder a requisição
      const itemPromises = [];

      if (packages && Array.isArray(packages)) {
        const insertPackage = `
          INSERT INTO shipment_packages (shipment_id, volume_number, product_id, weight, height, width, length)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        packages.forEach(p => {
          itemPromises.push(new Promise((resolve, reject) => {
            db.run(insertPackage, [shipmentId, p.volume_number, p.product_id || null, p.weight, p.height, p.width, p.length], (err) => {
              if (err) reject(err);
              else resolve();
            });
          }));
        });
      }

      const runFinalization = (itemsToProcess) => {
        if (itemsToProcess && Array.isArray(itemsToProcess)) {
          const insertItemSql = `INSERT INTO shipment_items (shipment_id, product_id, quantity) VALUES (?, ?, ?)`;
          const updateStockSql = `UPDATE products SET stock_qty = COALESCE(stock_qty, 0) - ? WHERE id = ?`;

          const qtyByProduct = {};

          itemsToProcess.forEach(item => {
            const prodId = parseInt(item.product_id || item.id, 10);
            const qty = parseInt(item.quantity, 10) || 1;
            if (prodId && !isNaN(prodId)) {
              qtyByProduct[prodId] = (qtyByProduct[prodId] || 0) + qty;
              itemPromises.push(new Promise((resolve, reject) => {
                db.run(insertItemSql, [shipmentId, prodId, qty], (err) => {
                  if (err) reject(err);
                  else resolve();
                });
              }));
            }
          });

          // Abater o estoque acumulado por produto de forma atômica (garantindo prodId numérico para o SQLite)
          Object.keys(qtyByProduct).forEach(prodKey => {
            const numericProdId = parseInt(prodKey, 10);
            const totalQty = qtyByProduct[prodKey];
            itemPromises.push(new Promise((resolve, reject) => {
              db.run(updateStockSql, [totalQty, numericProdId], function (err) {
                if (err) {
                  console.error(`❌ Erro ao atualizar estoque do produto ${numericProdId}:`, err.message);
                  reject(err);
                } else {
                  console.log(`✅ Estoque do produto ID ${numericProdId} reduzido em ${totalQty} un. Linhas alteradas: ${this.changes}`);
                  resolve();
                }
              });
            }));
          });
        }

        Promise.all(itemPromises).then(() => {
          db.run('DELETE FROM cart_items WHERE session_id = ?', [sessionId], (err) => {
            if (err) {
              console.error('Erro ao limpar carrinho após remessa:', err.message);
            }
            res.status(201).json({
              message: 'Solicitação de envio gerada com sucesso!',
              shipment_id: shipmentId,
              code
            });
          });
        }).catch(pErr => {
          console.error('Erro na gravação de pacotes/itens da remessa:', pErr.message);
          res.status(500).json({ error: pErr.message });
        });
      };

      if (cart_items && Array.isArray(cart_items) && cart_items.length > 0) {
        runFinalization(cart_items);
      } else {
        db.all('SELECT product_id, quantity FROM cart_items WHERE session_id = ?', [sessionId], (err, cartRows) => {
          if (err) {
            console.error('Erro ao buscar itens do carrinho para remessa:', err.message);
            runFinalization([]);
          } else {
            runFinalization(cartRows || []);
          }
        });
      }
    }
  );
};

  if (!targetClientId) {
    const itemsToCheck = cart_items || [];
    const firstProdId = itemsToCheck.length > 0 ? (itemsToCheck[0].product_id || itemsToCheck[0].id) : null;

    if (firstProdId) {
      db.get("SELECT client_id FROM products WHERE id = ?", [firstProdId], (err, pRow) => {
        const resolvedId = (!err && pRow && pRow.client_id) ? pRow.client_id : null;
        executeShipmentInsert(resolvedId);
      });
    } else {
      db.get("SELECT p.client_id FROM cart_items c JOIN products p ON c.product_id = p.id WHERE c.session_id = ? AND p.client_id IS NOT NULL LIMIT 1", [sessionId], (err, pRow) => {
        const resolvedId = (!err && pRow && pRow.client_id) ? pRow.client_id : null;
        executeShipmentInsert(resolvedId);
      });
    }
  } else {
    executeShipmentInsert(targetClientId);
  }
});

// 4. Listar solicitações de envio (suporta filtro por client_id, isolamento multi-tenant e include_details=1 em lote)
router.get('/', (req, res) => {
  let query = `
    SELECT 
      s.*,
      c.name AS client_name,
      c.branch_number AS client_branch,
      c.email AS client_email
    FROM shipments s
    LEFT JOIN clients c ON s.client_id = c.id
  `;
  const params = [];

  if (req.isClient) {
    if (!req.parentClientId) {
      // Conta Mãe: vê suas remessas e todas as remessas das sedes filhas
      query += ' WHERE (s.client_id = ? OR s.parent_client_id = ? OR s.billing_client_id = ?)';
      params.push(req.clientId, req.clientId, req.clientId);
    } else {
      // Conta Filha: vê as que ela solicitou ou faturadas para ela
      query += ' WHERE (s.client_id = ? OR s.billing_client_id = ?)';
      params.push(req.clientId, req.clientId);
    }
  } else {
    const filterClientId = req.query.client_id ? parseInt(req.query.client_id, 10) : req.clientId;
    if (filterClientId) {
      query += ' WHERE (s.client_id = ? OR s.parent_client_id = ? OR s.billing_client_id = ?)';
      params.push(filterClientId, filterClientId, filterClientId);
    }
  }

  query += ' ORDER BY s.created_at DESC, s.id DESC';

  const includeDetails = req.query.include_details === '1' || req.query.include_details === 'true';

  db.all(query, params, async (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const shipmentsList = rows || [];

    if (!includeDetails || shipmentsList.length === 0) {
      return res.json(shipmentsList);
    }

    try {
      const ids = shipmentsList.map(r => r.id);
      const CHUNK_SIZE = 400; // Respeitar limite de parâmetros do SQLite
      const itemsByShipment = new Map();
      const packagesByShipment = new Map();

      const queryAll = (sql, p) => new Promise((resolve, reject) => {
        db.all(sql, p, (qErr, qRows) => (qErr ? reject(qErr) : resolve(qRows || [])));
      });

      for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
        const chunk = ids.slice(i, i + CHUNK_SIZE);
        const placeholders = chunk.map(() => '?').join(',');

        const [chunkItems, chunkPackages] = await Promise.all([
          queryAll(
            `SELECT si.*, p.code as product_code, p.name as product_name, p.image_url
             FROM shipment_items si
             LEFT JOIN products p ON si.product_id = p.id
             WHERE si.shipment_id IN (${placeholders})`,
            chunk
          ),
          queryAll(
            `SELECT * FROM shipment_packages
             WHERE shipment_id IN (${placeholders})
             ORDER BY volume_number ASC`,
            chunk
          )
        ]);

        chunkItems.forEach(it => {
          if (!itemsByShipment.has(it.shipment_id)) itemsByShipment.set(it.shipment_id, []);
          itemsByShipment.get(it.shipment_id).push(it);
        });

        chunkPackages.forEach(pkg => {
          if (!packagesByShipment.has(pkg.shipment_id)) packagesByShipment.set(pkg.shipment_id, []);
          packagesByShipment.get(pkg.shipment_id).push(pkg);
        });
      }

      const detailed = shipmentsList.map(s => ({
        shipment: s,
        items: itemsByShipment.get(s.id) || [],
        packages: packagesByShipment.get(s.id) || []
      }));

      res.json(detailed);
    } catch (detailErr) {
      console.error('Erro ao carregar detalhes em lote das remessas:', detailErr);
      res.status(500).json({ error: 'Erro ao carregar detalhes das remessas.' });
    }
  });
});

// ============================================================================
// 4B. AÇÕES EM LOTE & INTEGRAÇÃO OFICIAL MELHOR ENVIO (ADMIN ONLY)
// ============================================================================

function dbAllAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function dbRunAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function dbGetAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row || null)));
  });
}

// Estorna os itens de uma remessa de volta ao estoque (com trava atômica para nunca estornar duas vezes)
async function restoreShipmentStockIfNeeded(shipmentId) {
  const claim = await dbRunAsync(
    `UPDATE shipments SET stock_restored = 1 WHERE id = ? AND COALESCE(stock_restored, 0) = 0`,
    [shipmentId]
  );
  if (!claim || claim.changes === 0) {
    return { restored: false, total_units: 0, items_count: 0 };
  }

  const items = await dbAllAsync(
    `SELECT product_id, quantity FROM shipment_items WHERE shipment_id = ?`,
    [shipmentId]
  );

  let totalUnits = 0;
  for (const item of items) {
    const qty = parseInt(item.quantity, 10) || 0;
    const prodId = parseInt(item.product_id, 10);
    if (prodId && !isNaN(prodId) && qty > 0) {
      await dbRunAsync(
        `UPDATE products SET stock_qty = COALESCE(stock_qty, 0) + ? WHERE id = ?`,
        [qty, prodId]
      );
      totalUnits += qty;
    }
  }

  return { restored: true, total_units: totalUnits, items_count: items.length };
}

// Alterar status de múltiplas remessas em lote (ex: aprovar 361 remessas em 1 clique)
router.post('/bulk-status', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Apenas administradores podem atualizar remessas em lote.' });
  }

  const { shipment_ids, status } = req.body || {};
  const validStatuses = ['em_aberto', 'separacao', 'em_preparacao', 'a_caminho', 'entregue', 'devolvido', 'cancelado'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Status inválido para atualização em lote.' });
  }

  const ids = Array.isArray(shipment_ids)
    ? [...new Set(shipment_ids.map(id => parseInt(id, 10)).filter(n => !isNaN(n) && n > 0))]
    : [];

  if (ids.length === 0) {
    return res.status(400).json({ error: 'Selecione ao menos uma remessa.' });
  }

  try {
    let totalUpdated = 0;
    let totalStockRestoredUnits = 0;
    const CHUNK = 400;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);
      const placeholders = chunk.map(() => '?').join(',');
      const sql = status === 'cancelado'
        ? `UPDATE shipments SET status = ?, canceled_at = COALESCE(canceled_at, CURRENT_TIMESTAMP), cancel_reason = COALESCE(NULLIF(cancel_reason, ''), 'Cancelado em lote pelo administrador') WHERE id IN (${placeholders}) AND status NOT IN ('entregue', 'delivered')`
        : `UPDATE shipments SET status = ? WHERE id IN (${placeholders})`;
      const r = await dbRunAsync(sql, [status, ...chunk]);
      totalUpdated += r.changes || 0;
    }

    // Se alterou para cancelado em lote, devolve automaticamente os itens ao estoque (1x por remessa)
    if (status === 'cancelado') {
      for (const sid of ids) {
        const sRow = await dbGetAsync(`SELECT status FROM shipments WHERE id = ?`, [sid]);
        if (sRow && sRow.status === 'cancelado') {
          const restored = await restoreShipmentStockIfNeeded(sid);
          totalStockRestoredUnits += restored.total_units || 0;
        }
      }
    }

    // Disparar webhooks em segundo plano para clientes com webhook configurado (sem travar a resposta)
    if (typeof dispatchClientWebhook === 'function') {
      setImmediate(async () => {
        for (const sid of ids) {
          try {
            await dispatchClientWebhook(sid, 'shipment.status_updated');
          } catch (_) {}
        }
      });
    }

    res.json({
      success: true,
      updated: totalUpdated,
      stock_restored_units: totalStockRestoredUnits,
      status,
      message: status === 'cancelado'
        ? `${totalUpdated} remessa(s) cancelada(s)${totalStockRestoredUnits > 0 ? ` e ${totalStockRestoredUnits} un devolvida(s) ao estoque` : ''}!`
        : `${totalUpdated} remessa(s) atualizada(s) com sucesso!`
    });
  } catch (err) {
    console.error('Erro em POST /api/shipments/bulk-status:', err);
    res.status(500).json({ error: 'Erro ao atualizar status em lote.' });
  }
});

// PLANO A: Enviar remessas selecionadas para o Carrinho do Melhor Envio (/api/v2/me/cart)
router.post('/melhor-envio/cart', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Apenas administradores podem enviar remessas ao Melhor Envio.' });
  }

  const {
    shipment_ids,
    service_id = 'auto',
    non_commercial,
    invoice_key = '',
    unitary_value = 10.0,
    force_resend = false,
    auto_emit_nfe
  } = req.body || {};

  const ids = Array.isArray(shipment_ids)
    ? [...new Set(shipment_ids.map(id => parseInt(id, 10)).filter(n => !isNaN(n) && n > 0))]
    : [];

  if (ids.length === 0) {
    return res.status(400).json({ error: 'Selecione ao menos uma remessa para enviar ao Carrinho Melhor Envio.' });
  }

  try {
    const config = await getMelhorEnvioConfig();
    const senderValidationError = validateSenderConfig(config);
    if (senderValidationError) {
      return res.status(400).json({ error: senderValidationError });
    }

    const blingCfg = await getBlingConfig();
    const blingReady = Boolean(blingCfg && blingCfg.isConnected && blingCfg.naturezaOperacaoId);
    const shouldAutoEmitNfe = auto_emit_nfe !== undefined
      ? Boolean(auto_emit_nfe)
      : Boolean(blingReady && blingCfg.autoEmitBeforeMeCart);

    if (shouldAutoEmitNfe && !blingReady) {
      return res.status(400).json({
        error: 'Emissão automática de NF-e está marcada, mas o Bling não está conectado ou sem Natureza de Operação configurada em Configurações.'
      });
    }

    const useNonCommercial = shouldAutoEmitNfe
      ? false
      : (non_commercial !== undefined ? Boolean(non_commercial) : config.nonCommercial);
    const effectiveServiceId = service_id || config.defaultServiceId || 'auto';
    const parsedUnitVal = parseFloat(unitary_value);
    const effectiveUnitVal = (!isNaN(parsedUnitVal) && parsedUnitVal >= 1) ? parsedUnitVal : (config.defaultDeclaredUnitValue || 10.0);

    // Buscar remessas, itens e pacotes em lote
    const placeholders = ids.map(() => '?').join(',');
    const shipments = await dbAllAsync(
      `SELECT s.*, c.cnpj_cpf AS client_cnpj_cpf, c.phone AS client_phone, c.email AS client_email
       FROM shipments s
       LEFT JOIN clients c ON s.client_id = c.id
       WHERE s.id IN (${placeholders})`,
      ids
    );

    const allItems = await dbAllAsync(
      `SELECT si.*,
              p.code AS product_code,
              p.name AS product_name,
              p.ncm,
              p.fiscal_unit_value,
              p.unit_weight,
              p.unit_height,
              p.unit_width,
              p.unit_length,
              pr.max_qty_per_box,
              pr.box_weight,
              pr.box_height,
              pr.box_width,
              pr.box_length
       FROM shipment_items si
       LEFT JOIN products p ON si.product_id = p.id
       LEFT JOIN packaging_rules pr ON p.id = pr.product_id
       WHERE si.shipment_id IN (${placeholders})`,
      ids
    );
    const allPackages = await dbAllAsync(
      `SELECT * FROM shipment_packages WHERE shipment_id IN (${placeholders}) ORDER BY volume_number ASC`,
      ids
    );

    const itemsByShip = new Map();
    allItems.forEach(it => {
      if (!itemsByShip.has(it.shipment_id)) itemsByShip.set(it.shipment_id, []);
      itemsByShip.get(it.shipment_id).push(it);
    });
    const pkgsByShip = new Map();
    allPackages.forEach(pk => {
      if (!pkgsByShip.has(pk.shipment_id)) pkgsByShip.set(pk.shipment_id, []);
      pkgsByShip.get(pk.shipment_id).push(pk);
    });

    const results = [];
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    let nfEmitted = 0;
    let nfReused = 0;

    // Quando emissão automática Bling está ativa, roda 1 por vez para respeitar limite de 3 req/seg do Bling
    const CONCURRENCY = shouldAutoEmitNfe ? 1 : 3;
    for (let i = 0; i < shipments.length; i += CONCURRENCY) {
      const slice = shipments.slice(i, i + CONCURRENCY);
      const sliceRes = await Promise.all(slice.map(async (s) => {
        if (s.melhor_envio_order_id && !force_resend && s.melhor_envio_status !== 'canceled') {
          skipped += 1;
          return {
            id: s.id,
            code: s.code,
            status: 'skipped',
            order_id: s.melhor_envio_order_id,
            nf_number: s.nf_number || '',
            nf_key: s.nf_key || '',
            nf_url: s.nf_url || '',
            message: 'Já enviada anteriormente ao Melhor Envio.'
          };
        }

        try {
          let effectiveInvoiceKey = (invoice_key && String(invoice_key).replace(/\D/g, '').length === 44)
            ? String(invoice_key).replace(/\D/g, '')
            : (s.nf_key && String(s.nf_key).replace(/\D/g, '').length === 44 ? String(s.nf_key).replace(/\D/g, '') : '');
          let nfNumber = s.nf_number || '';
          let nfUrl = s.nf_url || '';
          let nfAutoEmitted = false;

          // Emissão automática de NF-e no Bling ANTES de enviar ao Carrinho do Melhor Envio
          if (shouldAutoEmitNfe && effectiveInvoiceKey.length !== 44) {
            const nfRes = await emitShipmentNfeAuto(s.id, { unitaryFallbackValue: effectiveUnitVal });
            if (!nfRes.ok || !nfRes.nf_key || String(nfRes.nf_key).replace(/\D/g, '').length !== 44) {
              const errMsg = `NF-e não emitida: ${nfRes.error || 'Não foi possível obter a chave de 44 dígitos no Bling.'}`;
              await dbRunAsync(
                `UPDATE shipments SET melhor_envio_status = 'error', melhor_envio_error = ? WHERE id = ?`,
                [errMsg.slice(0, 500), s.id]
              );
              failed += 1;
              return {
                id: s.id,
                code: s.code,
                status: 'error',
                error: errMsg
              };
            }
            effectiveInvoiceKey = String(nfRes.nf_key).replace(/\D/g, '');
            nfNumber = nfRes.nf_number || '';
            nfUrl = nfRes.nf_url || '';
            if (nfRes.reused) nfReused += 1;
            else {
              nfEmitted += 1;
              nfAutoEmitted = true;
            }
          } else if (shouldAutoEmitNfe && effectiveInvoiceKey.length === 44) {
            nfReused += 1;
          }

          const shipItems = itemsByShip.get(s.id) || [];
          let packagesForMe = pkgsByShip.get(s.id) || [];

          // Se o Admin não fez override manual de volumes, recalcula pela regra oficial:
          // 1 unidade -> Dimensões/Peso Unitário; 2+ unidades na mesma remessa -> Caixa Master
          if (!s.is_manual_override && shipItems.length > 0) {
            const itemsWithRules = shipItems.map(it => ({
              product: {
                id: it.product_id,
                code: it.product_code,
                name: it.product_name,
                unit_weight: it.unit_weight,
                unit_height: it.unit_height,
                unit_width: it.unit_width,
                unit_length: it.unit_length
              },
              rule: {
                max_qty_per_box: it.max_qty_per_box || 1,
                box_weight: it.box_weight || 0.2,
                box_height: it.box_height || 10,
                box_width: it.box_width || 10,
                box_length: it.box_length || 10
              },
              quantity: it.quantity
            }));
            const recalc = calculatePackages(itemsWithRules);
            if (recalc && Array.isArray(recalc.packages) && recalc.packages.length > 0) {
              packagesForMe = recalc.packages;
              // Atualizar volumes salvos na remessa para manter consistência com o Melhor Envio
              await dbRunAsync(`DELETE FROM shipment_packages WHERE shipment_id = ?`, [s.id]);
              for (let idx = 0; idx < recalc.packages.length; idx += 1) {
                const pk = recalc.packages[idx];
                await dbRunAsync(
                  `INSERT INTO shipment_packages (shipment_id, volume_number, product_id, weight, height, width, length)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`,
                  [
                    s.id,
                    idx + 1,
                    pk.product_id || null,
                    parseFloat(pk.weight) || 0.3,
                    parseFloat(pk.height) || 10,
                    parseFloat(pk.width) || 10,
                    parseFloat(pk.length) || 10
                  ]
                );
              }
              await dbRunAsync(
                `UPDATE shipments SET total_volumes = ?, total_weight = ? WHERE id = ?`,
                [recalc.total_volumes, recalc.total_weight, s.id]
              );
              s.total_volumes = recalc.total_volumes;
              s.total_weight = recalc.total_weight;
            }
          }

          const meRes = await addShipmentToCart({
            shipment: s,
            items: shipItems,
            packages: packagesForMe,
            config,
            preferredServiceId: effectiveServiceId,
            nonCommercial: effectiveInvoiceKey ? false : useNonCommercial,
            invoiceKey: effectiveInvoiceKey,
            unitaryFallbackValue: effectiveUnitVal
          });

          const isAlreadyPaidByClient = String(s.payment_status || '').toLowerCase() === 'pago';
          const realPrice = (meRes.price !== null && !isNaN(meRes.price) && meRes.price > 0) ? meRes.price : null;
          let calcPrice = null;

          if (realPrice && !isAlreadyPaidByClient) {
            calcPrice = calculateFinalFreightPrice(realPrice, config.defaultMarkup, config.defaultFixedFee);
            await dbRunAsync(
              `UPDATE shipments
               SET melhor_envio_order_id = ?,
                   melhor_envio_protocol = ?,
                   melhor_envio_service_id = ?,
                   melhor_envio_status = 'cart',
                   melhor_envio_error = NULL,
                   selected_carrier = COALESCE(?, selected_carrier),
                   selected_service = COALESCE(?, selected_service),
                   delivery_days = COALESCE(?, delivery_days),
                   quoted_freight_cost = ?,
                   markup_percent = ?,
                   fixed_fee = ?,
                   final_freight_price = ?
               WHERE id = ?`,
              [
                meRes.order_id,
                meRes.protocol,
                meRes.service_id,
                meRes.carrier_name || null,
                meRes.service_name || null,
                meRes.delivery_days || null,
                calcPrice.raw_price,
                calcPrice.markup_percent,
                calcPrice.fixed_fee,
                calcPrice.final_price,
                s.id
              ]
            );
          } else {
            await dbRunAsync(
              `UPDATE shipments
               SET melhor_envio_order_id = ?,
                   melhor_envio_protocol = ?,
                   melhor_envio_service_id = ?,
                   melhor_envio_status = 'cart',
                   melhor_envio_error = NULL
               WHERE id = ?`,
              [meRes.order_id, meRes.protocol, meRes.service_id, s.id]
            );
          }

          sent += 1;
          return {
            id: s.id,
            code: s.code,
            status: 'sent',
            order_id: meRes.order_id,
            protocol: meRes.protocol,
            price: meRes.price,
            final_freight_price: calcPrice ? calcPrice.final_price : s.final_freight_price,
            service_id: meRes.service_id,
            nf_number: nfNumber,
            nf_key: effectiveInvoiceKey,
            nf_url: nfUrl,
            nf_auto_emitted: nfAutoEmitted
          };
        } catch (meErr) {
          const errMsg = meErr.message || 'Falha ao enviar para o carrinho Melhor Envio.';
          await dbRunAsync(
            `UPDATE shipments SET melhor_envio_status = 'error', melhor_envio_error = ? WHERE id = ?`,
            [errMsg.slice(0, 500), s.id]
          );
          failed += 1;
          return {
            id: s.id,
            code: s.code,
            status: 'error',
            error: errMsg
          };
        }
      }));
      results.push(...sliceRes);
      if (shouldAutoEmitNfe && i + CONCURRENCY < shipments.length) {
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }

    res.json({
      success: true,
      cart_url: config.cartDashboardUrl,
      total: shipments.length,
      sent,
      skipped,
      failed,
      nf_emitted: nfEmitted,
      nf_reused: nfReused,
      results
    });
  } catch (err) {
    console.error('Erro em POST /api/shipments/melhor-envio/cart:', err);
    res.status(500).json({ error: err.message || 'Erro ao enviar remessas ao Melhor Envio.' });
  }
});

// PLANO B: Pagar (Checkout com saldo ME), Gerar Etiquetas e Obter Link Oficial de Impressão PDF
router.post('/melhor-envio/checkout-and-print', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Apenas administradores podem gerar etiquetas oficiais.' });
  }

  const { shipment_ids, mode = 'checkout_and_print' } = req.body || {};
  const ids = Array.isArray(shipment_ids)
    ? [...new Set(shipment_ids.map(id => parseInt(id, 10)).filter(n => !isNaN(n) && n > 0))]
    : [];

  if (ids.length === 0) {
    return res.status(400).json({ error: 'Selecione ao menos uma remessa.' });
  }

  try {
    const config = await getMelhorEnvioConfig();
    if (!config.hasToken) {
      return res.status(400).json({ error: 'Token do Melhor Envio não configurado em Configurações.' });
    }

    const placeholders = ids.map(() => '?').join(',');
    const shipments = await dbAllAsync(
      `SELECT id, code, status, melhor_envio_order_id, melhor_envio_status, tracking_code
       FROM shipments
       WHERE id IN (${placeholders}) AND melhor_envio_order_id IS NOT NULL AND melhor_envio_order_id != ''`,
      ids
    );

    if (shipments.length === 0) {
      return res.status(400).json({
        error: 'Nenhuma das remessas selecionadas foi enviada ao Carrinho do Melhor Envio ainda. Clique primeiro em "Enviar p/ Carrinho Melhor Envio".'
      });
    }

    const allOrderIds = shipments.map(s => s.melhor_envio_order_id);
    const errors = [];
    let paidCount = 0;
    let generatedCount = 0;

    if (mode !== 'print_only') {
      // 1. Checkout apenas das que ainda não foram pagas/geradas
      const ordersToPay = shipments
        .filter(s => !s.melhor_envio_status || ['cart', 'pending'].includes(s.melhor_envio_status))
        .map(s => s.melhor_envio_order_id);

      if (ordersToPay.length > 0) {
        const checkoutChunks = await checkoutOrders(ordersToPay, config);
        for (const c of checkoutChunks) {
          if (c.ok) {
            paidCount += c.orders.length;
            const ph = c.orders.map(() => '?').join(',');
            await dbRunAsync(
              `UPDATE shipments SET melhor_envio_status = 'paid', melhor_envio_error = NULL WHERE melhor_envio_order_id IN (${ph})`,
              c.orders
            );
          } else {
            errors.push(`Checkout: ${c.error}`);
          }
        }
      }

      // 2. Gerar etiquetas oficiais
      const genChunks = await generateLabels(allOrderIds, config);
      for (const c of genChunks) {
        if (c.ok) {
          generatedCount += c.orders.length;
          const ph = c.orders.map(() => '?').join(',');
          await dbRunAsync(
            `UPDATE shipments
             SET melhor_envio_status = 'generated',
                 status = CASE WHEN status = 'em_aberto' THEN 'separacao' ELSE status END,
                 melhor_envio_error = NULL
             WHERE melhor_envio_order_id IN (${ph})`,
            c.orders
          );
        } else {
          errors.push(`Geração: ${c.error}`);
        }
      }
    }

    // 3. Obter URLs oficiais de impressão (PDF público)
    const printChunks = await printLabels(allOrderIds, 'public', config);
    const printUrls = [];
    for (const c of printChunks) {
      if (c.ok && c.data && c.data.url) {
        printUrls.push(c.data.url);
        const ph = c.orders.map(() => '?').join(',');
        await dbRunAsync(
          `UPDATE shipments SET melhor_envio_label_url = ? WHERE melhor_envio_order_id IN (${ph})`,
          [c.data.url, ...c.orders]
        );
      } else if (!c.ok) {
        errors.push(`Impressão: ${c.error}`);
      }
    }

    // 4. Tentar capturar rastreio imediato caso a transportadora já tenha emitido
    let trackingUpdated = 0;
    try {
      const { trackingMap } = await trackOrders(allOrderIds, config);
      for (const s of shipments) {
        const entry = trackingMap[s.melhor_envio_order_id];
        const obj = entry && (entry.object || entry);
        const newTrack = obj && obj.tracking ? String(obj.tracking).trim() : null;
        const newProtocol = obj && obj.protocol ? String(obj.protocol).trim() : null;
        if (newTrack && newTrack !== s.tracking_code) {
          await dbRunAsync(
            `UPDATE shipments SET tracking_code = ?, melhor_envio_protocol = COALESCE(?, melhor_envio_protocol) WHERE id = ?`,
            [newTrack, newProtocol, s.id]
          );
          trackingUpdated += 1;
        }
      }
    } catch (_) {}

    res.json({
      success: printUrls.length > 0 || errors.length === 0,
      eligible_count: shipments.length,
      paid_count: paidCount,
      generated_count: generatedCount,
      tracking_updated: trackingUpdated,
      print_urls: printUrls,
      cart_url: config.cartDashboardUrl,
      errors
    });
  } catch (err) {
    console.error('Erro em POST /api/shipments/melhor-envio/checkout-and-print:', err);
    res.status(500).json({ error: err.message || 'Erro ao gerar/imprimir etiquetas no Melhor Envio.' });
  }
});

let isAutoSyncMelhorEnvioRunning = false;

async function syncMelhorEnvioShipments({ shipmentIds = [], isAuto = false } = {}) {
  if (isAuto && isAutoSyncMelhorEnvioRunning) {
    return { skipped: true, reason: 'Sincronização já em andamento.' };
  }
  if (isAuto) isAutoSyncMelhorEnvioRunning = true;

  try {
    const config = await getMelhorEnvioConfig();
    if (!config.hasToken) {
      if (isAuto) return { skipped: true, reason: 'Token não configurado.' };
      const err = new Error('Token do Melhor Envio não configurado em Configurações.');
      err.statusCode = 400;
      throw err;
    }

    const ids = Array.isArray(shipmentIds)
      ? [...new Set(shipmentIds.map(id => parseInt(id, 10)).filter(n => !isNaN(n) && n > 0))]
      : [];

    let shipments;
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      shipments = await dbAllAsync(
        `SELECT id, code, status, payment_status, tracking_code,
                quoted_freight_cost, markup_percent, fixed_fee, final_freight_price,
                selected_carrier, selected_service, delivery_days,
                melhor_envio_order_id, melhor_envio_status, melhor_envio_protocol
         FROM shipments
         WHERE id IN (${placeholders}) AND melhor_envio_order_id IS NOT NULL AND melhor_envio_order_id != ''`,
        ids
      );
    } else if (isAuto) {
      // No auto-sync de 30 em 30 min, foca apenas nas remessas que ainda não finalizaram (entregue/cancelado)
      shipments = await dbAllAsync(
        `SELECT id, code, status, payment_status, tracking_code,
                quoted_freight_cost, markup_percent, fixed_fee, final_freight_price,
                selected_carrier, selected_service, delivery_days,
                melhor_envio_order_id, melhor_envio_status, melhor_envio_protocol
         FROM shipments
         WHERE melhor_envio_order_id IS NOT NULL AND melhor_envio_order_id != ''
           AND status NOT IN ('entregue', 'delivered', 'cancelado')`
      );
    } else {
      shipments = await dbAllAsync(
        `SELECT id, code, status, payment_status, tracking_code,
                quoted_freight_cost, markup_percent, fixed_fee, final_freight_price,
                selected_carrier, selected_service, delivery_days,
                melhor_envio_order_id, melhor_envio_status, melhor_envio_protocol
         FROM shipments
         WHERE melhor_envio_order_id IS NOT NULL AND melhor_envio_order_id != ''
           AND status != 'cancelado'
           AND (status NOT IN ('entregue', 'delivered') OR COALESCE(payment_status, 'em_aberto') != 'pago')`
      );
    }

    if (shipments.length === 0) {
      return {
        success: true,
        checked: 0,
        updated: 0,
        prices_updated: 0,
        webhooks_sent: 0,
        errors: [],
        message: 'Nenhuma remessa com etiqueta Melhor Envio vinculada para sincronizar.'
      };
    }

    const orderIds = shipments.map(s => s.melhor_envio_order_id);
    const { trackingMap, errors } = await trackOrders(orderIds, config);

    // Buscar detalhes oficiais (/me/orders/{id}) em lotes paralelos de 4 para obter preço real, datas e serviço escolhido
    const detailsMap = new Map();
    const DETAIL_CONCURRENCY = 4;
    for (let i = 0; i < shipments.length; i += DETAIL_CONCURRENCY) {
      const slice = shipments.slice(i, i + DETAIL_CONCURRENCY);
      const detResults = await Promise.all(slice.map(async (s) => {
        const det = await getOrderDetails(s.melhor_envio_order_id, config);
        return { orderId: s.melhor_envio_order_id, det };
      }));
      detResults.forEach(({ orderId, det }) => {
        if (det) detailsMap.set(orderId, det);
      });
    }

    let updated = 0;
    let pricesUpdated = 0;
    let webhooksSent = 0;

    for (const s of shipments) {
      const entry = trackingMap[s.melhor_envio_order_id];
      const obj = (entry && !entry.error) ? (entry.object || entry) : null;
      const det = detailsMap.get(s.melhor_envio_order_id) || null;
      if (!obj && !det) continue;

      const meStatus = (obj && obj.status ? String(obj.status).toLowerCase() : null)
        || (det && det.status)
        || s.melhor_envio_status;
      const isCanceled = meStatus === 'canceled' || Boolean(det && det.canceled_at);
      const isReturned = meStatus === 'undelivered';
      const isDelivered = meStatus === 'delivered' || Boolean(obj && obj.delivered_at) || Boolean(det && det.delivered_at);
      const isPosted = meStatus === 'posted' || Boolean(obj && obj.posted_at) || Boolean(det && det.posted_at);

      const newTracking = (obj && obj.tracking ? String(obj.tracking).trim() : null)
        || (det && det.tracking)
        || s.tracking_code
        || null;
      const newProtocol = (obj && obj.protocol ? String(obj.protocol).trim() : null)
        || (det && det.protocol)
        || s.melhor_envio_protocol
        || null;

      let nextFlowStatus = s.status;
      if (isCanceled) {
        nextFlowStatus = 'cancelado';
      } else if (isDelivered) {
        nextFlowStatus = 'entregue';
      } else if (isReturned) {
        nextFlowStatus = 'devolvido';
      } else if (isPosted) {
        nextFlowStatus = 'a_caminho';
      } else if (['generated', 'released', 'paid'].includes(meStatus) && s.status === 'em_aberto') {
        nextFlowStatus = 'separacao';
      }

      // Atualizar valor de cobrança com o preço REAL da etiqueta escolhida no Melhor Envio + % + Valor Fixo (se não quitado)
      const isAlreadyPaidByClient = String(s.payment_status || '').toLowerCase() === 'pago';
      let nextCost = s.quoted_freight_cost;
      let nextMarkup = s.markup_percent;
      let nextFixed = s.fixed_fee || 0;
      let nextFinalPrice = s.final_freight_price;
      let nextCarrier = (det && det.carrier_name) || (obj && obj.service && obj.service.company && obj.service.company.name) || s.selected_carrier;
      let nextService = (det && det.service_name) || (obj && obj.service && obj.service.name) || s.selected_service;
      let nextDeliveryDays = (det && det.delivery_days) || s.delivery_days;
      let priceChanged = false;

      if (!isAlreadyPaidByClient && det && det.price && det.price > 0) {
        const calc = calculateFinalFreightPrice(det.price, config.defaultMarkup, config.defaultFixedFee);
        const currFinal = parseFloat(s.final_freight_price) || 0;
        const currCost = parseFloat(s.quoted_freight_cost) || 0;
        if (Math.abs(calc.final_price - currFinal) > 0.009 || Math.abs(calc.raw_price - currCost) > 0.009) {
          priceChanged = true;
        }
        nextCost = calc.raw_price;
        nextMarkup = calc.markup_percent;
        nextFixed = calc.fixed_fee;
        nextFinalPrice = calc.final_price;
      }

      const trackingChanged = Boolean(newTracking && newTracking !== s.tracking_code);
      const statusChanged = nextFlowStatus !== s.status;
      const carrierChanged = nextCarrier !== s.selected_carrier || nextService !== s.selected_service;
      const effectiveMeStatus = isCanceled
        ? 'canceled'
        : (isDelivered ? 'delivered' : (isReturned ? 'undelivered' : (isPosted ? 'posted' : meStatus)));
      const meMetaChanged = effectiveMeStatus !== s.melhor_envio_status || newProtocol !== s.melhor_envio_protocol;

      if (trackingChanged || statusChanged || meMetaChanged || priceChanged || carrierChanged) {
        await dbRunAsync(
          `UPDATE shipments
           SET tracking_code = ?,
               status = ?,
               melhor_envio_status = ?,
               melhor_envio_protocol = ?,
               selected_carrier = ?,
               selected_service = ?,
               delivery_days = ?,
               quoted_freight_cost = ?,
               markup_percent = ?,
               fixed_fee = ?,
               final_freight_price = ?,
               cancel_reason = CASE WHEN ? = 'cancelado' THEN COALESCE(NULLIF(cancel_reason, ''), 'Cancelado no Melhor Envio') ELSE cancel_reason END,
               canceled_at = CASE WHEN ? = 'cancelado' THEN COALESCE(canceled_at, CURRENT_TIMESTAMP) ELSE canceled_at END,
               melhor_envio_error = NULL
           WHERE id = ?`,
          [
            newTracking,
            nextFlowStatus,
            effectiveMeStatus,
            newProtocol,
            nextCarrier,
            nextService,
            nextDeliveryDays,
            nextCost,
            nextMarkup,
            nextFixed,
            nextFinalPrice,
            nextFlowStatus,
            nextFlowStatus,
            s.id
          ]
        );
        if (nextFlowStatus === 'cancelado') {
          await restoreShipmentStockIfNeeded(s.id);
        }
        updated += 1;
        if (priceChanged) pricesUpdated += 1;

        if ((trackingChanged || statusChanged) && typeof dispatchClientWebhook === 'function') {
          try {
            const wh = await dispatchClientWebhook(s.id, 'shipment.status_updated');
            if (wh && wh.sent) webhooksSent += 1;
          } catch (_) {}
        }
      }
    }

    return {
      success: true,
      checked: shipments.length,
      updated,
      prices_updated: pricesUpdated,
      webhooks_sent: webhooksSent,
      errors,
      message: `${shipments.length} etiqueta(s) verificada(s): ${updated} atualizada(s), ${pricesUpdated} valor(es) ajustado(s) pelo preço real ME e ${webhooksSent} webhook(s) enviado(s).`
    };
  } finally {
    if (isAuto) isAutoSyncMelhorEnvioRunning = false;
  }
}

// PLANO A + B: Sincronizar Rastreios e Status Oficiais do Melhor Envio (e disparar Webhook p/ cliente)
router.post('/melhor-envio/sync-tracking', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Apenas administradores podem sincronizar rastreios.' });
  }

  const { shipment_ids } = req.body || {};

  try {
    const result = await syncMelhorEnvioShipments({ shipmentIds: shipment_ids || [], isAuto: false });
    res.json(result);
  } catch (err) {
    console.error('Erro em POST /api/shipments/melhor-envio/sync-tracking:', err);
    res.status(err.statusCode || 500).json({ error: err.message || 'Erro ao sincronizar rastreios no Melhor Envio.' });
  }
});

// 5. Obter detalhes da solicitação de envio (incluindo pacotes e itens)
router.get('/:id', (req, res) => {
  const shipmentId = req.params.id;

  const shipmentSql = `
    SELECT 
      s.*,
      c.name AS client_name,
      c.branch_number AS client_branch,
      c.email AS client_email,
      c.cnpj_cpf AS client_cnpj_cpf,
      c.phone AS client_phone
    FROM shipments s
    LEFT JOIN clients c ON s.client_id = c.id
    WHERE s.id = ?
  `;

  db.get(shipmentSql, [shipmentId], (err, shipment) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shipment) return res.status(404).json({ error: 'Solicitação de envio não encontrada.' });

    if (req.isClient && shipment.client_id !== req.clientId && shipment.parent_client_id !== req.clientId && shipment.billing_client_id !== req.clientId) {
      return res.status(403).json({ error: 'Você não tem permissão para visualizar esta remessa.' });
    }

    // Buscar Pacotes/Volumes
    db.all('SELECT * FROM shipment_packages WHERE shipment_id = ? ORDER BY volume_number ASC', [shipmentId], (pkgErr, packages) => {
      if (pkgErr) return res.status(500).json({ error: pkgErr.message });

      // Buscar Itens
      const itemsQuery = `
        SELECT si.*, p.code as product_code, p.name as product_name, p.image_url, p.ncm, p.fiscal_unit_value, p.fiscal_origin
        FROM shipment_items si
        JOIN products p ON si.product_id = p.id
        WHERE si.shipment_id = ?
      `;

      db.all(itemsQuery, [shipmentId], (itemErr, items) => {
        if (itemErr) return res.status(500).json({ error: itemErr.message });

        res.json({
          shipment,
          packages,
          items
        });
      });
    });
  });
});

// 5B. Editar dados do destinatário e endereço da remessa (Admin ou Cliente dono da remessa)
// Se a remessa estava com erro (ME / CEP / NF), limpa o erro e marca como 'corrigido' para nova tentativa de envio
router.put('/:id', (req, res) => {
  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID da remessa inválido.' });
  }

  db.get('SELECT * FROM shipments WHERE id = ?', [shipmentId], (err, shipment) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shipment) return res.status(404).json({ error: 'Remessa não encontrada.' });

    if (
      req.isClient &&
      Number(shipment.client_id) !== Number(req.clientId) &&
      Number(shipment.parent_client_id) !== Number(req.clientId) &&
      Number(shipment.billing_client_id) !== Number(req.clientId)
    ) {
      return res.status(403).json({ error: 'Você não tem permissão para editar esta remessa.' });
    }

    const shipStatus = String(shipment.status || '').toLowerCase();
    const meStatus = String(shipment.melhor_envio_status || '').toLowerCase();

    if (['a_caminho', 'dispatched', 'entregue', 'delivered', 'cancelado'].includes(shipStatus)) {
      return res.status(400).json({ error: 'Não é possível editar uma remessa que já foi despachada, entregue ou cancelada.' });
    }
    if (shipment.melhor_envio_order_id && ['paid', 'released', 'generated', 'posted', 'delivered'].includes(meStatus)) {
      return res.status(400).json({ error: 'Não é possível editar o endereço pois esta remessa já possui etiqueta paga/emitida no Melhor Envio.' });
    }

    const body = req.body || {};
    const recipientName = String(body.recipient_name !== undefined ? body.recipient_name : (shipment.recipient_name || '')).trim();
    const recipientDocRaw = body.recipient_document !== undefined ? body.recipient_document : (shipment.recipient_document || '');
    const recipientDocDigits = String(recipientDocRaw || '').replace(/\D/g, '');
    const recipientPhone = String(body.recipient_phone !== undefined ? body.recipient_phone : (shipment.recipient_phone || '')).trim();
    const recipientEmail = String(body.recipient_email !== undefined ? body.recipient_email : (shipment.recipient_email || '')).trim();

    const destCepDigits = String(body.dest_cep !== undefined ? body.dest_cep : (shipment.dest_cep || '')).replace(/\D/g, '');
    const destAddress = String(body.dest_address !== undefined ? body.dest_address : (shipment.dest_address || '')).trim();
    const destNumber = String(body.dest_number !== undefined ? body.dest_number : (shipment.dest_number || 'S/N')).trim() || 'S/N';
    const destComplement = String(body.dest_complement !== undefined ? body.dest_complement : (shipment.dest_complement || '')).trim();
    const destNeighborhood = String(body.dest_neighborhood !== undefined ? body.dest_neighborhood : (shipment.dest_neighborhood || '')).trim();
    const destCity = String(body.dest_city !== undefined ? body.dest_city : (shipment.dest_city || '')).trim();
    const destState = String(body.dest_state !== undefined ? body.dest_state : (shipment.dest_state || '')).trim().toUpperCase().slice(0, 2);
    const notes = body.notes !== undefined ? String(body.notes || '').trim() : (shipment.notes || '');

    if (!recipientName) {
      return res.status(400).json({ error: 'Informe o nome do destinatário.' });
    }
    if (recipientDocDigits && recipientDocDigits.length !== 11 && recipientDocDigits.length !== 14) {
      return res.status(400).json({ error: 'CPF/CNPJ do destinatário inválido (informe 11 dígitos para CPF ou 14 para CNPJ).' });
    }
    if (destCepDigits.length !== 8) {
      return res.status(400).json({ error: 'CEP de destino inválido. Informe exatamente 8 dígitos.' });
    }
    if (!destAddress || !destCity || destState.length !== 2) {
      return res.status(400).json({ error: 'Preencha endereço, cidade e UF (2 letras) do destinatário.' });
    }

    const hadError = Boolean(shipment.melhor_envio_error) || meStatus === 'error' || Boolean(shipment.nf_error);
    const nextMeStatus = hadError ? 'corrigido' : shipment.melhor_envio_status;
    const correctedBy = req.isClient ? 'Cliente' : 'Admin';

    db.run(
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
           dest_state = ?,
           notes = ?,
           melhor_envio_status = ?,
           melhor_envio_error = CASE WHEN ? = 1 THEN NULL ELSE melhor_envio_error END,
           nf_error = CASE WHEN ? = 1 THEN NULL ELSE nf_error END,
           corrected_at = CURRENT_TIMESTAMP,
           corrected_by = ?
       WHERE id = ?`,
      [
        recipientName,
        recipientDocDigits || null,
        recipientPhone || null,
        recipientEmail || null,
        destCepDigits,
        destAddress,
        destNumber,
        destComplement,
        destNeighborhood,
        destCity,
        destState,
        notes,
        nextMeStatus,
        hadError ? 1 : 0,
        hadError ? 1 : 0,
        correctedBy,
        shipmentId
      ],
      function (uErr) {
        if (uErr) {
          console.error('Erro ao atualizar dados da remessa:', uErr);
          return res.status(500).json({ error: 'Erro ao salvar alterações da remessa.' });
        }

        db.get(
          `SELECT s.*, c.name AS client_name, c.branch_number AS client_branch, c.email AS client_email, c.cnpj_cpf AS client_cnpj_cpf, c.phone AS client_phone
           FROM shipments s
           LEFT JOIN clients c ON s.client_id = c.id
           WHERE s.id = ?`,
          [shipmentId],
          (gErr, updated) => {
            res.json({
              success: true,
              was_error_corrected: hadError,
              message: hadError
                ? 'Dados corrigidos! Status alterado para "Corrigido" — pronto para nova tentativa de envio ao Melhor Envio.'
                : 'Dados da remessa atualizados com sucesso!',
              shipment: updated || shipment
            });
          }
        );
      }
    );
  });
});

// 6. ADMINISTRADOR: Sobrescrever Manualmente Volumes/Embalagens (Regra 9 do Escopo)
router.put('/:id/override-packages', (req, res) => {
  if (req.isClient) {
    return res.status(403).json({ error: 'Apenas administradores podem ajustar volumes manualmente.' });
  }

  const shipmentId = req.params.id;
  const { packages } = req.body; // Array de novos volumes ajustados pelo admin

  if (!packages || !Array.isArray(packages) || packages.length === 0) {
    return res.status(400).json({ error: 'Informe ao menos 1 volume válido.' });
  }

  // Deletar pacotes antigos e inserir os novos ajustados pelo admin
  db.run('DELETE FROM shipment_packages WHERE shipment_id = ?', [shipmentId], (err) => {
    if (err) return res.status(500).json({ error: err.message });

    const insertPackage = `
      INSERT INTO shipment_packages (shipment_id, volume_number, product_id, weight, height, width, length)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    packages.forEach((p, idx) => {
      db.run(insertPackage, [
        shipmentId,
        idx + 1,
        p.product_id || null,
        parseFloat(p.weight) || 0.1,
        parseFloat(p.height) || 10,
        parseFloat(p.width) || 10,
        parseFloat(p.length) || 10
      ]);
    });

    const newTotalVolumes = packages.length;
    const newTotalWeight = parseFloat(packages.reduce((acc, p) => acc + (parseFloat(p.weight) || 0), 0).toFixed(3));

    // Atualizar tabela principal de shipments
    const updateShipment = `
      UPDATE shipments SET
        total_volumes = ?,
        total_weight = ?,
        is_manual_override = 1
      WHERE id = ?
    `;

    db.run(updateShipment, [newTotalVolumes, newTotalWeight, shipmentId], (updateErr) => {
      if (updateErr) return res.status(500).json({ error: updateErr.message });
      res.json({
        message: 'Volumes ajustados manualmente pelo Administrador!',
        total_volumes: newTotalVolumes,
        total_weight: newTotalWeight
      });
    });
  });
});

// 7. Atualizar status da solicitação (Em aberto, Em preparação, Em transporte, Entregue, Devolvido, Cancelado) e Rastreio
router.put('/:id/status', (req, res) => {
  if (req.isClient) {
    return res.status(403).json({ error: 'Apenas administradores podem alterar o status de remessas.' });
  }

  const shipmentId = req.params.id;
  const { status, tracking_code, cancel_reason } = req.body;

  const validStatuses = ['draft', 'em_aberto', 'quoted', 'separacao', 'em_preparacao', 'a_caminho', 'dispatched', 'entregue', 'delivered', 'devolvido', 'cancelado'];
  if (status && !validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Status inválido.' });
  }

  const updates = [];
  const params = [];

  if (status) {
    updates.push('status = ?');
    params.push(status);
    if (status === 'cancelado') {
      updates.push('canceled_at = COALESCE(canceled_at, CURRENT_TIMESTAMP)');
      if (cancel_reason !== undefined) {
        updates.push('cancel_reason = ?');
        params.push(String(cancel_reason).trim());
      }
    }
  }

  if (tracking_code !== undefined) {
    updates.push('tracking_code = ?');
    params.push(tracking_code);
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'Nenhum campo para atualizar.' });
  }

  params.push(shipmentId);

  db.run(`UPDATE shipments SET ${updates.join(', ')} WHERE id = ?`, params, async function (err) {
    if (err) return res.status(500).json({ error: err.message });

    let stockRestoreRes = null;
    if (status === 'cancelado') {
      try {
        stockRestoreRes = await restoreShipmentStockIfNeeded(shipmentId);
      } catch (srErr) {
        console.warn('Aviso ao estornar estoque no cancelamento:', srErr.message);
      }
    }

    let webhookResult = null;
    try {
      if (typeof dispatchClientWebhook === 'function') {
        webhookResult = await dispatchClientWebhook(shipmentId, 'shipment.status_updated');
      }
    } catch (whErr) {
      console.warn('Aviso ao disparar webhook de atualização de status:', whErr.message);
    }

    res.json({
      message: status === 'cancelado' && stockRestoreRes && stockRestoreRes.restored
        ? `Remessa cancelada e ${stockRestoreRes.total_units} unidade(s) devolvida(s) ao estoque!`
        : 'Remessa atualizada com sucesso!',
      status,
      tracking_code,
      stock_restored: Boolean(stockRestoreRes && stockRestoreRes.restored),
      units_restored: stockRestoreRes ? stockRestoreRes.total_units : 0,
      webhook_dispatched: Boolean(webhookResult && webhookResult.sent)
    });
  });
});

// 7B. Cancelar remessa com estorno automático de estoque, remoção da Carteira e cancelamento opcional no Melhor Envio (Admin Only)
router.post('/:id/cancel', async (req, res) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Apenas administradores podem cancelar remessas.' });
  }

  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID de remessa inválido.' });
  }

  const { reason = '', cancel_in_melhor_envio = true } = req.body || {};
  const cleanReason = String(reason || '').trim() || 'Cancelado pelo administrador no Flow';

  try {
    const shipment = await dbGetAsync(`SELECT * FROM shipments WHERE id = ?`, [shipmentId]);
    if (!shipment) {
      return res.status(404).json({ error: 'Remessa não encontrada.' });
    }

    const currStatus = String(shipment.status || '').toLowerCase();
    if (['entregue', 'delivered'].includes(currStatus)) {
      return res.status(400).json({ error: 'Não é possível cancelar uma remessa que já foi entregue.' });
    }
    if (currStatus === 'cancelado') {
      return res.status(400).json({ error: 'Esta remessa já está cancelada.' });
    }

    // 1. Tentar cancelar também no Melhor Envio (se houver etiqueta vinculada e ainda não postada)
    let meCanceled = false;
    let meWarning = null;
    const meStatus = String(shipment.melhor_envio_status || '').toLowerCase();
    if (cancel_in_melhor_envio && shipment.melhor_envio_order_id && !['posted', 'delivered', 'canceled'].includes(meStatus)) {
      const meRes = await cancelOrderInMelhorEnvio(
        shipment.melhor_envio_order_id,
        shipment.melhor_envio_status,
        cleanReason
      );
      if (meRes && meRes.canceled) {
        meCanceled = true;
      } else if (meRes && meRes.error) {
        meWarning = meRes.error;
      }
    }

    // 2. Atualizar status da remessa para cancelado
    await dbRunAsync(
      `UPDATE shipments
       SET status = 'cancelado',
           cancel_reason = ?,
           canceled_at = CURRENT_TIMESTAMP,
           melhor_envio_status = CASE WHEN ? = 1 THEN 'canceled' ELSE melhor_envio_status END
       WHERE id = ?`,
      [cleanReason, meCanceled ? 1 : 0, shipmentId]
    );

    // 3. Devolver itens ao estoque (com trava anti-duplicidade)
    const stockRes = await restoreShipmentStockIfNeeded(shipmentId);

    // 4. Disparar webhook avisando o cliente (ex: Banlek)
    let webhookResult = null;
    try {
      if (typeof dispatchClientWebhook === 'function') {
        webhookResult = await dispatchClientWebhook(shipmentId, 'shipment.status_updated');
      }
    } catch (whErr) {
      console.warn('Aviso ao disparar webhook de cancelamento:', whErr.message);
    }

    const parts = ['Remessa cancelada com sucesso!'];
    if (stockRes.restored && stockRes.total_units > 0) {
      parts.push(`${stockRes.total_units} unidade(s) devolvida(s) ao estoque.`);
    }
    if (meCanceled) {
      parts.push('Etiqueta cancelada no Melhor Envio.');
    }

    res.json({
      success: true,
      shipment_id: shipmentId,
      status: 'cancelado',
      stock_restored: stockRes.restored,
      units_restored: stockRes.total_units,
      melhor_envio_canceled: meCanceled,
      melhor_envio_warning: meWarning,
      webhook_dispatched: Boolean(webhookResult && webhookResult.sent),
      message: parts.join(' ')
    });
  } catch (err) {
    console.error('Erro em POST /api/shipments/:id/cancel:', err);
    res.status(500).json({ error: err.message || 'Erro ao cancelar remessa.' });
  }
});

// 8. Excluir remessa / cobrança (Admin Only)
router.delete('/:id', (req, res) => {
  if (req.isClient) {
    return res.status(403).json({ error: 'Apenas administradores podem excluir remessas e cobranças.' });
  }

  const shipmentId = parseInt(req.params.id, 10);
  if (isNaN(shipmentId)) {
    return res.status(400).json({ error: 'ID de remessa inválido.' });
  }

  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    db.run('DELETE FROM shipment_packages WHERE shipment_id = ?', [shipmentId]);
    db.run('DELETE FROM shipment_items WHERE shipment_id = ?', [shipmentId]);
    db.run('DELETE FROM shipments WHERE id = ?', [shipmentId], function (err) {
      if (err) {
        db.run('ROLLBACK');
        console.error('Erro ao excluir remessa:', err);
        return res.status(500).json({ error: 'Erro ao excluir remessa do banco de dados.' });
      }

      db.run('COMMIT', (commitErr) => {
        if (commitErr) {
          console.error('Erro ao confirmar exclusão de remessa:', commitErr);
          return res.status(500).json({ error: 'Erro ao confirmar exclusão da remessa.' });
        }
        res.json({ success: true, message: 'Remessa/Cobrança excluída com sucesso!' });
      });
    });
  });
});

module.exports = router;
module.exports.syncMelhorEnvioShipments = syncMelhorEnvioShipments;
