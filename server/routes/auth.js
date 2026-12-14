const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('../database');
const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'personaliza_secret_key_2026';
const PASSWORD_SALT = process.env.PASSWORD_SALT || 'personaliza_salt_2026';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias
const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

// Controle de Rate Limit de Login contra Força Bruta (por IP)
const loginAttemptsMap = new Map();
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutos

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttemptsMap.get(ip);
  if (!entry) return { blocked: false };
  if (now - entry.firstAttemptAt > LOGIN_WINDOW_MS) {
    loginAttemptsMap.delete(ip);
    return { blocked: false };
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    const retrySeconds = Math.ceil((LOGIN_WINDOW_MS - (now - entry.firstAttemptAt)) / 1000);
    return { blocked: true, retrySeconds };
  }
  return { blocked: false };
}

function recordFailedLoginAttempt(ip) {
  const now = Date.now();
  const entry = loginAttemptsMap.get(ip);
  if (!entry || now - entry.firstAttemptAt > LOGIN_WINDOW_MS) {
    loginAttemptsMap.set(ip, { count: 1, firstAttemptAt: now });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttemptsMap.delete(ip);
}

// Configuração do Multer para Fotos de Perfil (Avatar) com filtro de segurança
const avatarStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = (path.extname(file.originalname) || '.png').toLowerCase();
    cb(null, 'avatar-' + uniqueSuffix + (ALLOWED_IMAGE_EXTS.has(ext) ? ext : '.png'));
  }
});
const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    const ext = (path.extname(file.originalname) || '').toLowerCase();
    const isImageMime = file.mimetype && file.mimetype.startsWith('image/');
    if (!ALLOWED_IMAGE_EXTS.has(ext) || !isImageMime) {
      return cb(new Error('Formato de arquivo não permitido. Envie apenas imagens (PNG, JPG, WEBP ou GIF).'));
    }
    cb(null, true);
  }
});

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password) + PASSWORD_SALT).digest('hex');
}

function generateToken(user) {
  const payload = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    parent_client_id: user.parent_client_id || null,
    sub_user_id: user.sub_user_id || null,
    timestamp: Date.now()
  };
  const str = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(str).digest('hex');
  return Buffer.from(str).toString('base64') + '.' + signature;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    const parts = cleanToken.split('.');
    if (parts.length !== 2) return null;
    const [payloadBase64, signature] = parts;
    const str = Buffer.from(payloadBase64, 'base64').toString('utf8');
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(str).digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const parsed = JSON.parse(str);
    if (!parsed || !parsed.id) return null;
    if (parsed.timestamp && (Date.now() - Number(parsed.timestamp) > TOKEN_TTL_MS)) {
      return null; // Token expirado
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

// POST /api/auth/login
router.post('/login', (req, res) => {
  const ip = getClientIp(req);
  const rateCheck = checkLoginRateLimit(ip);
  if (rateCheck.blocked) {
    return res.status(429).json({
      error: `Muitas tentativas de login. Aguarde ${Math.ceil(rateCheck.retrySeconds / 60)} minuto(s) antes de tentar novamente.`
    });
  }

  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email e senha são obrigatórios.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const inputHash = hashPassword(String(password));

  db.get(
    "SELECT id, name, email, password_hash, role, status, cnpj_cpf, phone, avatar_url, parent_client_id, branch_number, can_access_flow, can_access_store, can_access_finance, cep, address, address_number, complement, neighborhood, city, state FROM clients WHERE LOWER(email) = ?",
    [cleanEmail],
    (err, user) => {
      if (err) {
        return res.status(500).json({ error: 'Erro no servidor ao autenticar usuário.' });
      }

      if (!user) {
        // Fallback: verificar se o e-mail pertence a um Usuário Admin Adicional da Conta Mãe (client_users)
        return db.get(
          `SELECT cu.id AS sub_user_id, cu.name AS sub_name, cu.email AS sub_email, cu.password_hash AS sub_password_hash,
                  cu.phone AS sub_phone, cu.status AS sub_status,
                  c.id, c.name AS company_name, c.role, c.status AS company_status, c.cnpj_cpf, c.phone AS company_phone,
                  c.avatar_url, c.parent_client_id, c.branch_number, c.can_access_flow, c.can_access_store, c.can_access_finance,
                  c.cep, c.address, c.address_number, c.complement, c.neighborhood, c.city, c.state
           FROM client_users cu
           JOIN clients c ON cu.client_id = c.id
           WHERE LOWER(cu.email) = ?`,
          [cleanEmail],
          (subErr, subRow) => {
            if (subErr) {
              return res.status(500).json({ error: 'Erro no servidor ao autenticar usuário.' });
            }
            if (!subRow || subRow.sub_password_hash !== inputHash) {
              recordFailedLoginAttempt(ip);
              return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu email e senha.' });
            }
            if (subRow.sub_status !== 'active' || subRow.company_status !== 'active') {
              return res.status(403).json({ error: 'Sua conta está inativa. Entre em contato com o suporte.' });
            }

            clearLoginAttempts(ip);
            const mergedUser = {
              id: subRow.id,
              sub_user_id: subRow.sub_user_id,
              name: subRow.sub_name,
              company_name: subRow.company_name,
              email: subRow.sub_email,
              role: subRow.role || 'client',
              cnpj_cpf: subRow.cnpj_cpf,
              phone: subRow.sub_phone || subRow.company_phone,
              avatar_url: subRow.avatar_url || null,
              parent_client_id: subRow.parent_client_id || null,
              branch_number: subRow.branch_number || null,
              can_access_flow: subRow.can_access_flow !== undefined && subRow.can_access_flow !== null ? Number(subRow.can_access_flow) : 1,
              can_access_store: subRow.can_access_store !== undefined && subRow.can_access_store !== null ? Number(subRow.can_access_store) : 1,
              can_access_finance: subRow.can_access_finance !== undefined && subRow.can_access_finance !== null ? Number(subRow.can_access_finance) : 1,
              cep: subRow.cep || null,
              address: subRow.address || null,
              address_number: subRow.address_number || null,
              complement: subRow.complement || null,
              neighborhood: subRow.neighborhood || null,
              city: subRow.city || null,
              state: subRow.state || null
            };
            const token = generateToken(mergedUser);
            return res.json({ success: true, token, user: mergedUser });
          }
        );
      }

      if (user.password_hash !== inputHash) {
        recordFailedLoginAttempt(ip);
        return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu email e senha.' });
      }

      if (user.status !== 'active') {
        return res.status(403).json({ error: 'Sua conta está inativa. Entre em contato com o suporte.' });
      }

      clearLoginAttempts(ip);
      const token = generateToken(user);

      res.json({
        success: true,
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          cnpj_cpf: user.cnpj_cpf,
          phone: user.phone,
          avatar_url: user.avatar_url || null,
          parent_client_id: user.parent_client_id || null,
          branch_number: user.branch_number || null,
          can_access_flow: user.can_access_flow !== undefined && user.can_access_flow !== null ? Number(user.can_access_flow) : 1,
          can_access_store: user.can_access_store !== undefined && user.can_access_store !== null ? Number(user.can_access_store) : 1,
          can_access_finance: user.can_access_finance !== undefined && user.can_access_finance !== null ? Number(user.can_access_finance) : 1,
          cep: user.cep || null,
          address: user.address || null,
          address_number: user.address_number || null,
          complement: user.complement || null,
          neighborhood: user.neighborhood || null,
          city: user.city || null,
          state: user.state || null
        }
      });
    }
  );
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  const authHeader = req.headers.authorization;
  const decoded = verifyToken(authHeader);

  if (!decoded) {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido.' });
  }

  if (decoded.sub_user_id) {
    return db.get(
      `SELECT cu.id AS sub_user_id, cu.name AS sub_name, cu.email AS sub_email,
              cu.phone AS sub_phone, cu.status AS sub_status,
              c.id, c.name AS company_name, c.role, c.status AS company_status, c.cnpj_cpf, c.phone AS company_phone,
              c.avatar_url, c.parent_client_id, c.branch_number, c.can_access_flow, c.can_access_store, c.can_access_finance,
              c.cep, c.address, c.address_number, c.complement, c.neighborhood, c.city, c.state
       FROM client_users cu
       JOIN clients c ON cu.client_id = c.id
       WHERE cu.id = ? AND c.id = ?`,
      [decoded.sub_user_id, decoded.id],
      (err, subRow) => {
        if (err || !subRow || subRow.sub_status !== 'active' || subRow.company_status !== 'active') {
          return res.status(401).json({ error: 'Usuário não encontrado ou inativo.' });
        }
        return res.json({
          user: {
            id: subRow.id,
            sub_user_id: subRow.sub_user_id,
            name: subRow.sub_name,
            company_name: subRow.company_name,
            email: subRow.sub_email,
            role: subRow.role || 'client',
            status: 'active',
            cnpj_cpf: subRow.cnpj_cpf,
            phone: subRow.sub_phone || subRow.company_phone,
            avatar_url: subRow.avatar_url || null,
            parent_client_id: subRow.parent_client_id || null,
            branch_number: subRow.branch_number || null,
            can_access_flow: subRow.can_access_flow !== undefined && subRow.can_access_flow !== null ? Number(subRow.can_access_flow) : 1,
            can_access_store: subRow.can_access_store !== undefined && subRow.can_access_store !== null ? Number(subRow.can_access_store) : 1,
            can_access_finance: subRow.can_access_finance !== undefined && subRow.can_access_finance !== null ? Number(subRow.can_access_finance) : 1,
            cep: subRow.cep || null,
            address: subRow.address || null,
            address_number: subRow.address_number || null,
            complement: subRow.complement || null,
            neighborhood: subRow.neighborhood || null,
            city: subRow.city || null,
            state: subRow.state || null
          }
        });
      }
    );
  }

  db.get(
    "SELECT id, name, email, role, status, cnpj_cpf, phone, avatar_url, parent_client_id, branch_number, can_access_flow, can_access_store, can_access_finance, cep, address, address_number, complement, neighborhood, city, state FROM clients WHERE id = ?",
    [decoded.id],
    (err, user) => {
      if (err || !user) {
        return res.status(401).json({ error: 'Usuário não encontrado.' });
      }
      res.json({ user });
    }
  );
});

// POST /api/auth/avatar - Upload de foto de perfil
router.post('/avatar', uploadAvatar.single('avatar'), (req, res) => {
  const authHeader = req.headers.authorization;
  const decoded = verifyToken(authHeader);

  if (!decoded) {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido.' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'Nenhum arquivo de imagem foi enviado.' });
  }

  const avatarUrl = `/uploads/${req.file.filename}`;

  db.run(
    `UPDATE clients SET avatar_url = ? WHERE id = ?`,
    [avatarUrl, decoded.id],
    function (err) {
      if (err) {
        console.error('Erro ao atualizar avatar:', err);
        return res.status(500).json({ error: 'Erro ao salvar avatar no banco de dados.' });
      }
      res.json({
        success: true,
        avatarUrl,
        message: 'Foto de perfil atualizada com sucesso!'
      });
    }
  );
});

// DELETE /api/auth/avatar - Remover foto de perfil
router.delete('/avatar', (req, res) => {
  const authHeader = req.headers.authorization;
  const decoded = verifyToken(authHeader);

  if (!decoded) {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido.' });
  }

  db.run(
    `UPDATE clients SET avatar_url = NULL WHERE id = ?`,
    [decoded.id],
    function (err) {
      if (err) {
        return res.status(500).json({ error: 'Erro ao remover foto de perfil.' });
      }
      res.json({ success: true, message: 'Foto de perfil removida com sucesso.' });
    }
  );
});

// PUT /api/auth/me - Atualizar perfil do usuário autenticado (somente via token assinado)
router.put('/me', (req, res) => {
  const authHeader = req.headers.authorization;
  const decoded = verifyToken(authHeader);

  if (!decoded || !decoded.id) {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido. Faça login novamente.' });
  }

  const targetUserId = Number(decoded.id);

  const { name, phone, cnpj_cpf, doc, cnpj, password, avatar_url } = req.body;
  const finalDoc = cnpj_cpf !== undefined ? cnpj_cpf : (doc !== undefined ? doc : (cnpj !== undefined ? cnpj : null));
  const finalPhone = phone ? phone.trim() : null;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'O nome é obrigatório.' });
  }

  // Se for um usuário adicional da Conta Mãe (client_users), atualiza apenas o seu próprio perfil/senha
  if (decoded.sub_user_id) {
    const subId = Number(decoded.sub_user_id);
    if (password && password.trim().length > 0) {
      const cleanPass = password.trim();
      if (cleanPass.length < 6) {
        return res.status(400).json({ error: 'A nova senha deve ter no mínimo 6 caracteres.' });
      }
      const pHash = hashPassword(cleanPass);
      return db.run(
        `UPDATE client_users SET name = ?, phone = ?, password_hash = ? WHERE id = ? AND client_id = ?`,
        [name.trim(), finalPhone, pHash, subId, targetUserId],
        function (err) {
          if (err) return res.status(500).json({ error: 'Erro ao atualizar perfil e senha.' });
          return res.json({ success: true, message: 'Perfil e senha atualizados com sucesso.' });
        }
      );
    }
    return db.run(
      `UPDATE client_users SET name = ?, phone = ? WHERE id = ? AND client_id = ?`,
      [name.trim(), finalPhone, subId, targetUserId],
      function (err) {
        if (err) return res.status(500).json({ error: 'Erro ao atualizar perfil.' });
        return res.json({ success: true, message: 'Perfil atualizado com sucesso.' });
      }
    );
  }

  const hasAvatarUpdate = avatar_url !== undefined;

  if (password && password.trim().length > 0) {
    const cleanPass = password.trim();
    if (cleanPass.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter no mínimo 6 caracteres.' });
    }
    const pHash = hashPassword(cleanPass);
    const sql = hasAvatarUpdate
      ? `UPDATE clients SET name = ?, phone = ?, cnpj_cpf = ?, password_hash = ?, avatar_url = ? WHERE id = ?`
      : `UPDATE clients SET name = ?, phone = ?, cnpj_cpf = ?, password_hash = ? WHERE id = ?`;
    const params = hasAvatarUpdate
      ? [name.trim(), finalPhone, finalDoc, pHash, avatar_url, targetUserId]
      : [name.trim(), finalPhone, finalDoc, pHash, targetUserId];

    db.run(sql, params, function (err) {
      if (err) {
        console.error('Erro ao atualizar perfil com senha:', err);
        return res.status(500).json({ error: 'Erro ao atualizar dados no banco de dados.' });
      }
      db.get(
        "SELECT id, name, email, role, status, cnpj_cpf, phone, avatar_url, parent_client_id, branch_number, can_access_flow, can_access_store, can_access_finance, cep, address, address_number, complement, neighborhood, city, state FROM clients WHERE id = ?",
        [targetUserId],
        (gErr, user) => {
          if (gErr || !user) return res.json({ success: true, message: 'Perfil e senha atualizados com sucesso.' });
          res.json({ success: true, message: 'Perfil e senha atualizados com sucesso.', user });
        }
      );
    });
  } else {
    const sql = hasAvatarUpdate
      ? `UPDATE clients SET name = ?, phone = ?, cnpj_cpf = ?, avatar_url = ? WHERE id = ?`
      : `UPDATE clients SET name = ?, phone = ?, cnpj_cpf = ? WHERE id = ?`;
    const params = hasAvatarUpdate
      ? [name.trim(), finalPhone, finalDoc, avatar_url, targetUserId]
      : [name.trim(), finalPhone, finalDoc, targetUserId];

    db.run(sql, params, function (err) {
      if (err) {
        console.error('Erro ao atualizar perfil sem senha:', err);
        return res.status(500).json({ error: 'Erro ao atualizar dados no banco de dados.' });
      }
      db.get(
        "SELECT id, name, email, role, status, cnpj_cpf, phone, avatar_url, parent_client_id, branch_number, can_access_flow, can_access_store, can_access_finance, cep, address, address_number, complement, neighborhood, city, state FROM clients WHERE id = ?",
        [targetUserId],
        (gErr, user) => {
          if (gErr || !user) return res.json({ success: true, message: 'Perfil atualizado com sucesso.' });
          res.json({ success: true, message: 'Perfil atualizado com sucesso.', user });
        }
      );
    });
  }
});

module.exports = router;
module.exports.verifyToken = verifyToken;
module.exports.generateToken = generateToken;
module.exports.hashPassword = hashPassword;


