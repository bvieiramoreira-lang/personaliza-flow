/**
 * Personaliza Flow - ERP Logístico (Vanilla JS)
 * Frontend Application Logic
 */

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
window.escapeHtml = escapeHtml;

const BRASILIA_TZ = 'America/Sao_Paulo';

function parseServerDate(value) {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const raw = String(value).trim();
  if (!raw) return null;

  // SQLite CURRENT_TIMESTAMP retorna "YYYY-MM-DD HH:MM:SS" em UTC (sem "T" e sem "Z").
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
    const d = new Date(raw.replace(' ', 'T') + 'Z');
    return isNaN(d.getTime()) ? null : d;
  }

  // Datas puras "YYYY-MM-DD" sem hora: manter no dia exato em Brasília
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(raw + 'T12:00:00-03:00');
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}
window.parseServerDate = parseServerDate;

function getServerTimestamp(value) {
  const d = parseServerDate(value);
  return d ? d.getTime() : NaN;
}

function formatServerDateTime(value, options = {}, fallback = '-') {
  const d = parseServerDate(value);
  if (!d) return fallback;
  return d.toLocaleString('pt-BR', { timeZone: BRASILIA_TZ, ...options });
}
window.formatServerDateTime = formatServerDateTime;

function formatServerDate(value, options = {}, fallback = '-') {
  const d = parseServerDate(value);
  if (!d) return fallback;
  return d.toLocaleDateString('pt-BR', { timeZone: BRASILIA_TZ, ...options });
}
window.formatServerDate = formatServerDate;

let currentAuthUser = null;
try {
  const userJson = localStorage.getItem('authUser');
  if (userJson) {
    currentAuthUser = JSON.parse(userJson);
  }
} catch (e) {
  console.error('Erro ao ler authUser:', e);
}

// Proteção de Rota: Redirecionar para login.html se não houver usuário ou token autenticado
if ((!currentAuthUser || !localStorage.getItem('authToken')) && !window.location.pathname.includes('login.html')) {
  localStorage.removeItem('authUser');
  localStorage.removeItem('authToken');
  window.location.href = '/login.html';
}

let currentRole = currentAuthUser ? currentAuthUser.role : (localStorage.getItem('appRole') || 'admin');

// ==========================================================================
// INTERCEPTOR GLOBAL DE FETCH (AUTENTICAÇÃO & MULTI-TENANT)
// ==========================================================================
(function() {
  const originalFetch = window.fetch;
  window.fetch = function(url, options = {}) {
    try {
      const token = localStorage.getItem('authToken');
      const userStr = localStorage.getItem('authUser');
      let user = currentAuthUser;
      if (!user && userStr) {
        try { user = JSON.parse(userStr); } catch (e) {}
      }

      const isApiCall = typeof url === 'string' && (url.startsWith('/api') || url.includes('/api/'));
      if (isApiCall) {
        const opts = options || {};
        let headers = opts.headers || {};

        if (typeof Headers !== 'undefined' && headers instanceof Headers) {
          if (token && !headers.has('Authorization')) {
            headers.set('Authorization', `Bearer ${token}`);
          }
          if (user && user.id && !headers.has('x-user-id')) {
            headers.set('x-user-id', String(user.id));
          }
          if (user && user.role === 'client' && !headers.has('x-target-client-id')) {
            headers.set('x-target-client-id', String(user.id));
          }
        } else if (Array.isArray(headers)) {
          if (token && !headers.some(h => h[0].toLowerCase() === 'authorization')) {
            headers.push(['Authorization', `Bearer ${token}`]);
          }
          if (user && user.id && !headers.some(h => h[0].toLowerCase() === 'x-user-id')) {
            headers.push(['x-user-id', String(user.id)]);
          }
          if (user && user.role === 'client' && !headers.some(h => h[0].toLowerCase() === 'x-target-client-id')) {
            headers.push(['x-target-client-id', String(user.id)]);
          }
        } else {
          headers = { ...headers };
          if (token && !headers['Authorization'] && !headers['authorization']) {
            headers['Authorization'] = `Bearer ${token}`;
          }
          if (user && user.id && !headers['x-user-id']) {
            headers['x-user-id'] = String(user.id);
          }
          if (user && user.role === 'client' && !headers['x-target-client-id']) {
            headers['x-target-client-id'] = String(user.id);
          }
        }

        opts.headers = headers;
        return originalFetch.call(this, url, opts);
      }
    } catch (e) {
      console.error('Erro no interceptor de fetch:', e);
    }
    return originalFetch.call(this, url, options);
  };
})();

function initApp() {
  if (!currentAuthUser) return;
  
  initSidebarPin();
  renderUserTopBar();
  if (typeof setAppRole === 'function') setAppRole(currentRole);
  if (typeof initNavigation === 'function') initNavigation();
  if (typeof initGreeting === 'function') initGreeting();
  if (typeof loadProducts === 'function') loadProducts();
  if (typeof loadCart === 'function') loadCart();
  if (typeof loadShipments === 'function') loadShipments();
  if (typeof loadAddresses === 'function') loadAddresses();
  if (typeof loadSettings === 'function') loadSettings();
  if (typeof initFormEvents === 'function') initFormEvents();
  if (typeof loadStoreCart === 'function') loadStoreCart();
  if (currentRole === 'admin' && typeof loadClients === 'function') loadClients();
  if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
}

function getInitials(name) {
  if (!name) return 'PF';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function updateAvatarInitials() {
  const name = currentAuthUser ? currentAuthUser.name : 'Personaliza Flow';
  const initials = getInitials(name);
  const avatarUrl = currentAuthUser && currentAuthUser.avatar_url ? currentAuthUser.avatar_url : null;

  // 1. Avatar de Minha Conta na Página
  const myAccountAvatar = document.getElementById('my-account-avatar-circle');
  if (myAccountAvatar) {
    if (avatarUrl) {
      myAccountAvatar.innerHTML = `<img src="${avatarUrl}" alt="${escapeHtml(name)}">`;
      myAccountAvatar.style.background = '#e2e8f0';
    } else {
      myAccountAvatar.innerHTML = escapeHtml(initials);
      myAccountAvatar.style.background = 'linear-gradient(135deg, #1d4ed8, #3b82f6)';
    }
  }

  // 2. Avatar da Barra Lateral Inferior (Atalho Minha Conta)
  const stripAvatar = document.getElementById('strip-user-avatar');
  if (stripAvatar) {
    if (avatarUrl) {
      stripAvatar.innerHTML = `<img src="${avatarUrl}" alt="${escapeHtml(name)}">`;
      stripAvatar.style.background = '#e2e8f0';
    } else {
      stripAvatar.innerHTML = escapeHtml(initials);
      stripAvatar.style.background = 'linear-gradient(135deg, #1d4ed8, #2563eb)';
    }
  }

  // 3. Botão de remover foto na tela de Minha Conta
  const btnRemove = document.getElementById('btn-remove-avatar');
  if (btnRemove) {
    if (avatarUrl) {
      btnRemove.classList.remove('hidden');
    } else {
      btnRemove.classList.add('hidden');
    }
  }
}

function renderUserTopBar() {
  const roleSelector = document.querySelector('.role-selector');
  if (roleSelector && currentAuthUser) {
    let userBadge = document.getElementById('user-profile-badge');
    if (!userBadge) {
      userBadge = document.createElement('div');
      userBadge.id = 'user-profile-badge';
      userBadge.style.cssText = 'display: flex; align-items: center; gap: 0.75rem; background: #ffffff; padding: 0.35rem 0.85rem; border-radius: 20px; border: 1px solid var(--border-color); font-size: 0.83rem; margin-left: 0.75rem; box-shadow: var(--shadow-sm);';
      roleSelector.parentNode.appendChild(userBadge);
    }
    userBadge.innerHTML = `
      <span style="font-weight: 600; color: var(--text-primary); cursor: pointer;" onclick="switchTab('tab-my-account')" title="Clique para abrir Minha Conta">${escapeHtml(currentAuthUser.name)}</span>
    `;

    // Se for cliente comum (não admin), oculta a chave seletora de perfil
    if (currentAuthUser.role === 'client') {
      roleSelector.style.display = 'none';
    }
  }
  updateAvatarInitials();
}

function handleLogout() {
  localStorage.removeItem('authToken');
  localStorage.removeItem('authUser');
  localStorage.removeItem('appRole');
  window.location.href = '/login.html';
}

/* ==========================================================================
   GESTÃO DO MENU LATERAL (FIXAR / DESAFIXAR & FLYOUT HOVER)
   ========================================================================== */
function initSidebarPin() {
  const savedPin = localStorage.getItem('pf_sidebar_pinned');
  // Padrão: fixado (true) caso o usuário nunca tenha alterado
  const isPinned = savedPin !== 'false';
  const chkPin = document.getElementById('chk-pin-menu');
  if (chkPin) {
    chkPin.checked = isPinned;
  }
  applySidebarPinState(isPinned);
  setupSidebarHover();
}

function toggleSidebarPin(isPinned) {
  localStorage.setItem('pf_sidebar_pinned', isPinned ? 'true' : 'false');
  applySidebarPinState(isPinned);
}
window.toggleSidebarPin = toggleSidebarPin;

function applySidebarPinState(isPinned) {
  const wrapper = document.getElementById('sidebar-wrapper');
  if (!wrapper) return;
  if (isPinned) {
    wrapper.classList.remove('unpinned');
    wrapper.classList.remove('hover-open');
  } else {
    wrapper.classList.add('unpinned');
    wrapper.classList.remove('hover-open');
  }
}

function setupSidebarHover() {
  const wrapper = document.getElementById('sidebar-wrapper');
  if (!wrapper) return;

  let closeTimer = null;

  wrapper.addEventListener('mouseenter', () => {
    if (wrapper.classList.contains('unpinned')) {
      if (closeTimer) clearTimeout(closeTimer);
      wrapper.classList.add('hover-open');
    }
  });

  wrapper.addEventListener('mouseleave', () => {
    if (wrapper.classList.contains('unpinned')) {
      closeTimer = setTimeout(() => {
        wrapper.classList.remove('hover-open');
      }, 150);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

/* ==========================================================================
   1. NAVEGAÇÃO ENTRE ABAS & GESTÃO DE PERFIS (CLIENTE VS ADMIN)
   ========================================================================== */

function initGreeting() {
  const greetingEl = document.getElementById('welcome-greeting-text');
  if (!greetingEl) return;

  const currentHour = new Date().getHours();
  let greetingText = 'Boa tarde';

  if (currentHour < 12) {
    greetingText = 'Bom dia';
  } else if (currentHour >= 18) {
    greetingText = 'Boa noite';
  }

  const userName = currentAuthUser ? currentAuthUser.name : 'Personaliza Brindes';
  greetingEl.textContent = `${greetingText}, ${userName}`;
}

function setAppRole(role) {
  // Se usuário autenticado for cliente, ele nunca pode virar admin
  if (currentAuthUser && currentAuthUser.role === 'client') {
    role = 'client';
  }

  currentRole = role;
  localStorage.setItem('appRole', role);
  const btnClient = document.getElementById('btn-role-client');
  const btnAdmin = document.getElementById('btn-role-admin');
  const adminElements = document.querySelectorAll('.admin-only');
  const clientElements = document.querySelectorAll('.client-only');

  if (role === 'admin') {
    if (btnAdmin) btnAdmin.classList.add('active');
    if (btnClient) btnClient.classList.remove('active');
    adminElements.forEach(el => {
      if (!el.classList.contains('tab-page')) {
        el.classList.remove('hidden');
      }
    });
    clientElements.forEach(el => el.classList.add('hidden'));

    const flowGroup = document.getElementById('cat-group-flow');
    const storeGroup = document.getElementById('cat-group-store');
    const financeGroup = document.getElementById('cat-group-finance');
    const motherGroup = document.getElementById('cat-group-mother');
    const integrationsGroup = document.getElementById('cat-group-integrations');
    if (flowGroup) flowGroup.classList.remove('hidden');
    if (storeGroup) storeGroup.classList.remove('hidden');
    if (financeGroup) financeGroup.classList.remove('hidden');
    if (motherGroup) motherGroup.classList.add('hidden');
    if (integrationsGroup) integrationsGroup.classList.remove('hidden');
    document.querySelectorAll('.strip-item[data-tab="tab-my-products"], .strip-item[data-tab="tab-shipments"], .strip-item[data-tab="tab-billing"], .strip-item[data-tab="tab-store-catalog"], .strip-item[data-tab="tab-integrations"]').forEach(el => el.classList.remove('hidden'));
  } else {
    if (btnClient) btnClient.classList.add('active');
    if (btnAdmin) btnAdmin.classList.remove('active');
    adminElements.forEach(el => el.classList.add('hidden'));
    clientElements.forEach(el => {
      if (!el.classList.contains('tab-page')) {
        el.classList.remove('hidden');
      }
    });

    const isChildBranch = Boolean(currentAuthUser && currentAuthUser.parent_client_id);
    const canFlow = isChildBranch ? (Number(currentAuthUser.can_access_flow ?? 1) !== 0) : true;
    const canStore = isChildBranch ? (Number(currentAuthUser.can_access_store ?? 1) !== 0) : true;
    const canFinance = Number(currentAuthUser?.can_access_finance ?? 1) !== 0;

    const flowGroup = document.getElementById('cat-group-flow');
    const storeGroup = document.getElementById('cat-group-store');
    const financeGroup = document.getElementById('cat-group-finance');
    const motherGroup = document.getElementById('cat-group-mother');
    const integrationsGroup = document.getElementById('cat-group-integrations');

    if (flowGroup) flowGroup.classList.toggle('hidden', !canFlow);
    if (storeGroup) storeGroup.classList.toggle('hidden', !canStore);
    if (financeGroup) financeGroup.classList.toggle('hidden', !canFinance);
    if (motherGroup) motherGroup.classList.toggle('hidden', isChildBranch);
    if (integrationsGroup) integrationsGroup.classList.add('hidden');

    document.querySelectorAll('.strip-item[data-tab="tab-my-products"], .strip-item[data-tab="tab-shipments"]').forEach(el => el.classList.toggle('hidden', !canFlow));
    document.querySelectorAll('.strip-item[data-tab="tab-billing"]').forEach(el => el.classList.toggle('hidden', !canFinance));
    document.querySelectorAll('.strip-item[data-tab="tab-integrations"]').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.strip-item[data-tab="tab-store-catalog"]').forEach(el => el.classList.toggle('hidden', !canStore));

    if (!isChildBranch && typeof refreshMotherApprovalsBadge === 'function') {
      refreshMotherApprovalsBadge();
    }

    // Se estiver em uma aba exclusiva de admin ou financeira bloqueada ao trocar para cliente, vai para a home
    const activePage = document.querySelector('.tab-page:not(.hidden)');
    if (activePage && (activePage.id === 'tab-products' || activePage.id === 'tab-settings' || activePage.id === 'tab-clients' || activePage.id === 'page-client-detail' || activePage.id === 'page-add-client' || activePage.id === 'page-product-form' || activePage.id === 'tab-admin-store-orders' || activePage.id === 'tab-admin-store-settings' || activePage.id === 'page-store-product-form' || activePage.id === 'page-billing-receive' || activePage.id === 'tab-integrations' || (!canFinance && (activePage.id === 'tab-billing' || activePage.id === 'tab-invoices-nf')))) {
      switchTab(canFlow ? 'tab-home' : 'tab-store-catalog');
    } else if (!canFlow && activePage && activePage.id === 'tab-home') {
      switchTab('tab-store-catalog');
    }
  }

  // Recarregar/filtrar remessas para mostrar/esconder botões e filtros de admin
  if (typeof filterShipments === 'function') {
    filterShipments();
  } else if (typeof renderShipmentCards === 'function' && window.allDetailedShipments) {
    renderShipmentCards(window.allDetailedShipments);
  }
  if (typeof refreshSystemNotifications === 'function') {
    refreshSystemNotifications();
  }
}

function canCurrentUserSeeFinance() {
  if (currentRole === 'admin') return true;
  return Number(currentAuthUser?.can_access_finance ?? 1) !== 0;
}
window.canCurrentUserSeeFinance = canCurrentUserSeeFinance;

function switchTab(targetTab) {
  if (targetTab === 'tab-integrations' && currentRole !== 'admin') {
    targetTab = 'tab-home';
  }
  if ((targetTab === 'tab-billing' || targetTab === 'tab-invoices-nf') && !canCurrentUserSeeFinance()) {
    targetTab = 'tab-home';
  }
  const stripItems = document.querySelectorAll('.strip-item[data-tab]');
  const panelItems = document.querySelectorAll('.panel-item[data-tab]');
  const tabPages = document.querySelectorAll('.tab-page');

  let activeNavTab = targetTab;
  if (targetTab === 'page-client-detail' || targetTab === 'page-add-client') activeNavTab = 'tab-clients';
  if (targetTab === 'page-branch-form') activeNavTab = (typeof branchFormReturnTab !== 'undefined' && branchFormReturnTab === 'page-client-detail') ? 'tab-clients' : 'tab-mother-branches';
  if (targetTab === 'page-product-form') activeNavTab = (typeof productFormReturnTab !== 'undefined' && productFormReturnTab === 'page-client-detail') ? 'tab-clients' : 'tab-products';
  if (targetTab === 'page-store-product-form') activeNavTab = (typeof storeProductFormReturnTab !== 'undefined' && storeProductFormReturnTab === 'page-client-detail') ? 'tab-clients' : 'tab-admin-store-settings';
  if (targetTab === 'page-billing-receive') activeNavTab = (typeof receiveBillingReturnTab !== 'undefined' && receiveBillingReturnTab === 'page-client-detail') ? 'tab-clients' : 'tab-billing';
  if (targetTab === 'page-store-product-detail') activeNavTab = 'tab-store-catalog';
  if (targetTab === 'page-store-order-detail') {
    if (typeof storeOrderDetailReturnTab !== 'undefined' && storeOrderDetailReturnTab === 'tab-admin-store-orders') activeNavTab = 'tab-admin-store-orders';
    else if (typeof storeOrderDetailReturnTab !== 'undefined' && storeOrderDetailReturnTab === 'tab-mother-approvals') activeNavTab = 'tab-mother-approvals';
    else if (typeof storeOrderDetailReturnTab !== 'undefined' && storeOrderDetailReturnTab === 'tab-billing') activeNavTab = 'tab-billing';
    else if (typeof storeOrderDetailReturnTab !== 'undefined' && storeOrderDetailReturnTab === 'tab-invoices-nf') activeNavTab = 'tab-invoices-nf';
    else if (typeof storeOrderDetailReturnTab !== 'undefined' && storeOrderDetailReturnTab === 'page-client-detail') activeNavTab = 'tab-clients';
    else activeNavTab = 'tab-store-orders';
  }

  const activeStripTab = (activeNavTab === 'tab-settings') ? 'tab-clients' : activeNavTab;
  stripItems.forEach(s => s.classList.toggle('active', s.getAttribute('data-tab') === activeStripTab));
  panelItems.forEach(p => p.classList.toggle('active', p.getAttribute('data-tab') === activeNavTab));

  if (activeNavTab === 'tab-clients' || activeNavTab === 'tab-settings') {
    const configGroup = document.getElementById('cat-group-config');
    if (configGroup) configGroup.classList.remove('collapsed');
  }

  tabPages.forEach(page => {
    if (page.id === targetTab) {
      page.classList.remove('hidden');
    } else {
      page.classList.add('hidden');
    }
  });

  const greetingContainer = document.getElementById('welcome-greeting-container');
  if (greetingContainer) {
    if (targetTab === 'tab-home') {
      greetingContainer.classList.remove('hidden');
    } else {
      greetingContainer.classList.add('hidden');
    }
  }

  if (targetTab === 'tab-cart') {
    loadCart();
    if (typeof loadNetworkBillingOptions === 'function') {
      loadNetworkBillingOptions('flow-checkout-billing-select');
    }
  }
  if (targetTab === 'tab-mother-branches') {
    if (typeof loadMotherBranches === 'function') loadMotherBranches();
  }
  if (targetTab === 'tab-mother-approvals') {
    if (typeof loadMotherApprovals === 'function') loadMotherApprovals();
  }
  if (targetTab === 'tab-addresses') {
    loadAddresses();
  }
  if (targetTab === 'tab-billing') {
    if (currentRole !== 'admin' && typeof markClientDocsAsSeen === 'function') {
      markClientDocsAsSeen('billing', latestClientBillingDocKeys);
      setNavAlertBadge('nav-badge-billing', 'nav-badge-billing-count', 0);
    }
    loadBillingData();
  }
  if (targetTab === 'tab-invoices-nf') {
    if (currentRole !== 'admin' && typeof markClientDocsAsSeen === 'function') {
      markClientDocsAsSeen('nf', latestClientNfDocKeys);
      setNavAlertBadge('nav-badge-invoices-nf', 'nav-badge-invoices-nf-count', 0);
    }
    loadInvoicesNfData();
  }
  if (targetTab === 'tab-products' || targetTab === 'tab-my-products') {
    loadProducts();
  }
  if (targetTab === 'tab-clients') {
    loadClients();
  }
  if (targetTab === 'tab-my-account') {
    loadMyAccountData();
  }
  if (targetTab === 'tab-store-catalog') {
    loadStoreCatalog();
    loadStoreCart();
  }
  if (targetTab === 'tab-store-cart') {
    loadStoreCart();
  }
  if (targetTab === 'tab-store-orders') {
    loadClientStoreOrders();
  }
  if (targetTab === 'tab-store-billing') {
    loadStoreBilling();
  }
  if (targetTab === 'tab-admin-store-orders') {
    loadAdminStoreOrders();
  }
  if (targetTab === 'tab-admin-store-settings') {
    loadAdminStoreOverview();
    loadAdminAllStoreProducts();
  }
  if (targetTab === 'tab-integrations') {
    if (typeof loadIntegrationsPanel === 'function') loadIntegrationsPanel();
  }

  const mainContent = document.querySelector('.main-content');
  if (mainContent) {
    mainContent.scrollTop = 0;
  }
  if (typeof refreshSystemNotifications === 'function') {
    refreshSystemNotifications();
  }
}

function initNavigation() {
  const stripItems = document.querySelectorAll('.strip-item[data-tab]');
  const panelItems = document.querySelectorAll('.panel-item[data-tab]');

  stripItems.forEach(item => {
    item.addEventListener('click', () => switchTab(item.getAttribute('data-tab')));
  });

  panelItems.forEach(item => {
    item.addEventListener('click', () => {
      switchTab(item.getAttribute('data-tab'));
      // Se o menu estiver no modo flutuante (desafixado), fecha após o clique
      const wrapper = document.getElementById('sidebar-wrapper');
      if (wrapper && wrapper.classList.contains('unpinned')) {
        wrapper.classList.remove('hover-open');
      }
    });
  });
}

/* ==========================================================================
   MINHA CONTA - CARREGAMENTO & ATUALIZAÇÃO DE PERFIL
   ========================================================================== */
async function loadMyAccountData() {
  if (!currentAuthUser) return;
  
  // Preencher inicialmente com os dados já disponíveis
  fillMyAccountForm(currentAuthUser);

  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      if (data.user) {
        currentAuthUser = { ...currentAuthUser, ...data.user };
        localStorage.setItem('authUser', JSON.stringify(currentAuthUser));
        fillMyAccountForm(currentAuthUser);
        updateAvatarInitials();
      }
    }
  } catch (err) {
    console.error('Erro ao buscar perfil atualizado:', err);
  }
}
window.loadMyAccountData = loadMyAccountData;

function fillMyAccountForm(user) {
  const inputName = document.getElementById('my-account-name');
  const inputEmail = document.getElementById('my-account-email');
  const inputDoc = document.getElementById('my-account-doc');
  const inputPhone = document.getElementById('my-account-phone');
  const cardName = document.getElementById('my-account-card-name');
  const cardEmail = document.getElementById('my-account-card-email');
  const cardRole = document.getElementById('my-account-card-role');

  if (inputName) inputName.value = user.name || '';
  if (inputEmail) inputEmail.value = user.email || '';
  if (inputDoc) inputDoc.value = user.cnpj_cpf || '';
  if (inputPhone) inputPhone.value = user.phone || '';

  if (cardName) cardName.textContent = user.name || 'Usuário';
  if (cardEmail) cardEmail.textContent = user.email || '-';
  if (cardRole) {
    cardRole.textContent = user.role === 'admin' ? 'Administrador' : 'Cliente';
  }
}

async function handleSaveMyAccount(event) {
  if (event) event.preventDefault();
  const feedbackEl = document.getElementById('my-account-feedback');
  const btnSave = document.getElementById('btn-save-my-account');

  const name = document.getElementById('my-account-name').value.trim();
  const doc = document.getElementById('my-account-doc').value.trim();
  const phone = document.getElementById('my-account-phone').value.trim();
  const password = document.getElementById('my-account-password').value;
  const confirmPassword = document.getElementById('my-account-confirm-password').value;

  if (!name) {
    showMyAccountFeedback('Por favor, informe seu nome completo ou da empresa.', 'error');
    showToast('Por favor, informe seu nome completo ou da empresa.', 'error');
    return;
  }

  const isChangingPassword = Boolean(password || confirmPassword);

  if (isChangingPassword) {
    if (!password) {
      showMyAccountFeedback('Por favor, digite a nova senha desejada.', 'error');
      showToast('Por favor, digite a nova senha desejada.', 'error');
      return;
    }
    if (password.length < 6) {
      showMyAccountFeedback('A nova senha deve possuir no mínimo 6 caracteres.', 'error');
      showToast('A nova senha deve possuir no mínimo 6 caracteres.', 'error');
      return;
    }
    if (!confirmPassword) {
      showMyAccountFeedback('Por favor, preencha a confirmação da nova senha.', 'error');
      showToast('Por favor, preencha a confirmação da nova senha.', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showMyAccountFeedback('As senhas digitadas não coincidem. Verifique e tente novamente.', 'error');
      showToast('As senhas digitadas não coincidem.', 'error');
      return;
    }
  }

  try {
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.textContent = 'Salvando...';
    }

    const payload = {
      name,
      cnpj_cpf: doc,
      phone,
      password: isChangingPassword ? password.trim() : undefined
    };

    const res = await fetch('/api/auth/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao salvar alterações.');
    }

    if (data.user) {
      currentAuthUser = { ...currentAuthUser, ...data.user };
      localStorage.setItem('authUser', JSON.stringify(currentAuthUser));
      fillMyAccountForm(currentAuthUser);
      updateAvatarInitials();
      initGreeting();
      renderUserTopBar();
    }

    // Limpa campos de senha por segurança
    const passInput = document.getElementById('my-account-password');
    const confirmPassInput = document.getElementById('my-account-confirm-password');
    if (passInput) passInput.value = '';
    if (confirmPassInput) confirmPassInput.value = '';

    const msg = isChangingPassword 
      ? 'Dados cadastrais e nova senha atualizados com sucesso!' 
      : 'Dados cadastrais atualizados com sucesso!';

    showMyAccountFeedback(msg, 'success');
    showToast(msg, 'success');
  } catch (err) {
    console.error('Erro ao atualizar perfil:', err);
    showMyAccountFeedback(err.message || 'Erro de conexão com o servidor.', 'error');
    showToast(err.message || 'Erro de conexão com o servidor.', 'error');
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.textContent = 'Salvar Alterações';
    }
  }
}
window.handleSaveMyAccount = handleSaveMyAccount;

function showMyAccountFeedback(msg, type) {
  const feedbackEl = document.getElementById('my-account-feedback');
  if (!feedbackEl) return;
  feedbackEl.textContent = msg;
  feedbackEl.className = type === 'success' ? 'feedback-success' : 'feedback-error';
  feedbackEl.classList.remove('hidden');

  setTimeout(() => {
    feedbackEl.classList.add('hidden');
  }, 5000);
}

/* --------------------------------------------------------------------------
   GESTÃO DE UPLOAD & REMOÇÃO DE FOTO DE PERFIL (AVATAR)
   -------------------------------------------------------------------------- */
async function handleAvatarFileSelect(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];

  if (!file.type.startsWith('image/')) {
    showMyAccountFeedback('Por favor, selecione um arquivo de imagem válido (PNG, JPG, JPEG, WEBP).', 'error');
    input.value = '';
    return;
  }

  // Limite de 5MB
  if (file.size > 5 * 1024 * 1024) {
    showMyAccountFeedback('A foto deve possuir tamanho máximo de 5MB.', 'error');
    input.value = '';
    return;
  }

  const formData = new FormData();
  formData.append('avatar', file);

  try {
    showMyAccountFeedback('Enviando foto de perfil...', 'success');

    const res = await fetch('/api/auth/avatar', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Falha ao realizar upload da foto de perfil.');
    }

    if (data.avatarUrl) {
      currentAuthUser.avatar_url = data.avatarUrl;
      localStorage.setItem('authUser', JSON.stringify(currentAuthUser));
      updateAvatarInitials();
      showMyAccountFeedback('Foto de perfil atualizada com sucesso!', 'success');
    }
  } catch (err) {
    console.error('Erro no upload de foto de perfil:', err);
    showMyAccountFeedback(err.message || 'Erro ao enviar foto para o servidor.', 'error');
  } finally {
    input.value = '';
  }
}
window.handleAvatarFileSelect = handleAvatarFileSelect;

async function handleRemoveAvatar() {
  if (!confirm('Deseja remover sua foto de perfil?')) return;

  try {
    const res = await fetch('/api/auth/avatar', {
      method: 'DELETE'
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Falha ao remover foto de perfil.');
    }

    currentAuthUser.avatar_url = null;
    localStorage.setItem('authUser', JSON.stringify(currentAuthUser));
    updateAvatarInitials();
    showMyAccountFeedback('Foto de perfil removida com sucesso.', 'success');
  } catch (err) {
    console.error('Erro ao remover avatar:', err);
    showMyAccountFeedback(err.message || 'Erro de conexão com o servidor.', 'error');
  }
}
window.handleRemoveAvatar = handleRemoveAvatar;



/* ==========================================================================
   2. GESTÃO DE PRODUTOS
   ========================================================================== */
let cachedProducts = [];

async function loadProducts() {
  try {
    const res = await fetch('/api/products');
    const data = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(data)) {
      throw new Error((data && data.error) || `Erro HTTP ${res.status} ao carregar produtos.`);
    }
    cachedProducts = data;

    renderProductsSelect(cachedProducts);
    renderProductsTable(cachedProducts);
    renderMyProductsCatalog(cachedProducts);
  } catch (err) {
    console.error('Erro ao carregar produtos:', err);
  }
}

async function uploadProductImage(inputElement) {
  if (!inputElement.files || !inputElement.files[0]) return;
  const file = inputElement.files[0];
  const formData = new FormData();
  formData.append('image', file);

  try {
    const res = await fetch('/api/products/upload', {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      throw new Error('Falha no upload da imagem.');
    }
    const data = await res.json();
    document.getElementById('prod-image-url').value = data.imageUrl;

    const previewContainer = document.getElementById('prod-image-preview-container');
    const previewImg = document.getElementById('prod-image-preview-img');
    if (previewContainer && previewImg) {
      previewImg.src = data.imageUrl;
      previewContainer.style.display = 'flex';
    }
    showToast('Imagem enviada com sucesso!');
  } catch (err) {
    alert('Erro ao enviar imagem: ' + err.message);
  }
}

function renderProductsSelect(products) {
  const selects = document.querySelectorAll('.product-select-dropdown');
  selects.forEach(select => {
    const currentVal = select.value;
    select.innerHTML = '<option value="">-- Selecione um produto --</option>' +
      (products || []).map(p => `<option value="${p.id}">${p.code} - ${p.name} (Estoque: ${p.stock_qty || 0})</option>`).join('');
    if (currentVal) select.value = currentVal;
  });
}

function renderProductsTable(products) {
  const tbody = document.getElementById('products-table-body');
  if (!tbody) return;

  if (!products || products.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 2rem;">Nenhum produto cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = products.map(p => `
    <tr style="border-bottom: 1px solid #f1f5f9;">
      <td style="padding: 0.75rem 1rem; font-weight: 700; font-family: monospace;">${p.code || '-'}</td>
      <td style="padding: 0.75rem 1rem; color: #64748b;">${p.order_number || '-'}</td>
      <td style="padding: 0.75rem 1rem;">
        <div style="display: flex; align-items: center; gap: 0.75rem;">
          <img src="${p.image_url || '/images/garrafa.png'}" onerror="this.src='/images/garrafa.png'" style="width: 36px; height: 36px; object-fit: cover; border-radius: 6px; border: 1px solid #e2e8f0;">
          <div>
            <div style="font-weight: 600; color: #1e293b;">${p.name || ''}</div>
            <div style="font-size: 0.78rem; color: #64748b;">${p.description || ''}</div>
          </div>
        </div>
      </td>
      <td style="padding: 0.75rem 1rem;">${p.unit_weight || 0} kg</td>
      <td style="padding: 0.75rem 1rem; font-size: 0.8rem; color: #64748b;">${p.unit_length || 0}x${p.unit_width || 0}x${p.unit_height || 0} cm</td>
      <td style="padding: 0.75rem 1rem; font-weight: 600;">${p.max_qty_per_box || 1} un</td>
      <td style="padding: 0.75rem 1rem; font-size: 0.8rem; color: #64748b;">${p.box_length || 0}x${p.box_width || 0}x${p.box_height || 0} cm</td>
      <td style="padding: 0.75rem 1rem;">${p.box_weight || 0} kg</td>
      <td style="padding: 0.75rem 1rem; text-align: center;">
        <div style="display: flex; gap: 0.35rem; justify-content: center; flex-wrap: wrap;">
          <button class="btn btn-secondary btn-sm" onclick="openStockEntryModal(${p.id})" title="Lançar Entrada de Estoque" style="padding: 0.25rem 0.55rem; font-size: 0.74rem; background: #ecfdf5; border: 1px solid #86efac; color: #15803d; font-weight: 700;">+ Estoque</button>
          <button class="btn btn-secondary btn-sm" onclick="editProduct(${p.id})" title="Editar Produto" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;">Editar</button>
          <button class="btn btn-danger btn-sm" onclick="deleteProduct(${p.id})" title="Excluir Produto" style="padding: 0.25rem 0.5rem; font-size: 0.75rem; background: #ef4444; color: #fff; border: none; border-radius: 4px; cursor: pointer;">Excluir</button>
        </div>
      </td>
    </tr>
  `).join('');
}

async function deleteProduct(productId) {
  if (!confirm('Tem certeza que deseja excluir este produto? Esta ação removerá também as regras de embalagem associadas.')) return;

  try {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'DELETE'
    });

    const data = await res.json();
    if (!res.ok) {
      showToast('Erro ao excluir produto: ' + (data.error || 'Falha na requisição'), 'error');
      return;
    }

    showToast('Produto excluído com sucesso!', 'success');
    await loadProducts();
  } catch (err) {
    showToast('Erro de conexão ao excluir produto.', 'error');
  }
}

function renderMyProductsCatalog(products) {
  const container = document.getElementById('my-products-grid-container');
  if (!container) return;

  if (!products || products.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; background: #ffffff; border-radius: 16px; border: 1px solid var(--border-color);">
        <p style="font-size: 1.1rem; color: var(--text-muted);">Nenhum produto encontrado no estoque.</p>
      </div>
    `;
    return;
  }

  // Mapear quantidades que já foram adicionadas ao carrinho para abater do estoque disponível
  const cartItemsMap = {};
  if (currentCart && currentCart.items) {
    currentCart.items.forEach(item => {
      cartItemsMap[item.product_id] = (cartItemsMap[item.product_id] || 0) + item.quantity;
    });
  }

  container.innerHTML = products.map(p => {
    const imgSrc = p.image_url || '/images/garrafa.png';
    const totalStock = p.stock_qty !== undefined && p.stock_qty !== null ? Number(p.stock_qty) : 0;
    const inCartQty = cartItemsMap[p.id] || 0;
    const availableStock = totalStock - inCartQty;

    const unitWeight = parseFloat(p.unit_weight !== undefined ? p.unit_weight : p.unit_weight_kg || 0);
    const unitLength = p.unit_length !== undefined ? p.unit_length : p.unit_length_cm || 0;
    const unitWidth = p.unit_width !== undefined ? p.unit_width : p.unit_width_cm || 0;
    const unitHeight = p.unit_height !== undefined ? p.unit_height : p.unit_height_cm || 0;
    const safeName = p.name.replace(/'/g, "\\'");

    const isNegativeOrZero = availableStock <= 0;
    const stockBadgeHTML = isNegativeOrZero
      ? `<span class="product-card-stock-qty" style="color: #dc2626; font-weight: 800;">${availableStock} un${inCartQty > 0 ? ' (' + inCartQty + ' no carrinho)' : ''}</span>`
      : `<span class="product-card-stock-qty" style="color: #16a34a; font-weight: 700;">${availableStock} un</span>`;

    const orderBadgeHTML = p.order_number 
      ? `<span style="font-size: 0.73rem; background: #e0f2fe; color: #0369a1; font-weight: 700; padding: 2px 8px; border-radius: 4px;">Pedido: ${p.order_number}</span>`
      : '';

    return `
      <div class="product-catalog-card">
        <div class="product-card-img-wrapper" onclick="openImagePreview('${imgSrc}', '${safeName}')" title="Clique para expandir a imagem">
          <div style="position: absolute; top: 10px; left: 10px; display: flex; gap: 0.4rem; flex-wrap: wrap; z-index: 2;">
            <span class="product-card-badge" style="position: relative; top: 0; left: 0;">${p.code}</span>
            ${orderBadgeHTML}
          </div>
          <img src="${imgSrc}" alt="${p.name}" class="product-card-img" onerror="this.src='/images/garrafa.png'">
        </div>
        <div class="product-card-body">
          <h3 class="product-card-title">${p.name}</h3>
          <p class="product-card-desc">${p.description || 'Produto personalizado em estoque no centro de distribuição.'}</p>
          
          <div class="product-card-stock" style="display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
            <div>
              <span style="color: var(--text-muted);">Estoque Disponível:</span>
              ${stockBadgeHTML}
            </div>
            ${currentRole === 'admin' ? `<button type="button" class="btn btn-secondary btn-sm" onclick="openStockEntryModal(${p.id})" style="padding: 0.2rem 0.55rem; font-size: 0.72rem; background: #ecfdf5; border: 1px solid #86efac; color: #15803d; font-weight: 700;">+ Lançar Estoque</button>` : ''}
          </div>

          <div class="product-card-specs">
            <span>Peso Unit.: <strong>${unitWeight.toFixed(3)} kg</strong></span>
            <span>Dimensões: <strong>${unitLength}x${unitWidth}x${unitHeight} cm</strong></span>
            <span>Caixa Padrão: <strong>máx ${p.max_qty_per_box || 1} un/caixa</strong></span>
          </div>

          <div class="product-card-footer" style="display: flex; gap: 0.4rem; width: 100%; margin-top: auto; padding-top: 0.75rem; align-items: flex-end;">
            <div style="display: flex; flex-direction: column; gap: 0.2rem; width: 68px; flex-shrink: 0;">
              <span style="font-size: 0.68rem; color: var(--text-muted); font-weight: 700;">QTD:</span>
              <input type="number" id="catalog-qty-${p.id}" value="1" min="1" style="width: 100%; padding: 0.45rem 0.2rem; border: 1px solid var(--border-color); border-radius: 8px; font-weight: 700; text-align: center; font-size: 0.9rem;">
            </div>
            <button class="btn btn-primary" style="flex: 1; padding: 0.5rem 0.35rem; white-space: nowrap; font-size: 0.78rem; font-weight: 700; justify-content: center; height: 36px; line-height: 1;" onclick="addCatalogItemToCart(${p.id}, '${safeName}')">
              Enviar Carrinho
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function openImagePreview(imgSrc, productName) {
  const imgEl = document.getElementById('image-preview-src');
  const titleEl = document.getElementById('image-preview-title');
  if (imgEl) imgEl.src = imgSrc;
  if (titleEl) titleEl.textContent = productName;
  openModal('modal-image-preview');
}

async function addCatalogItemToCart(productId, productName) {
  const input = document.getElementById(`catalog-qty-${productId}`);
  const qtyVal = input ? parseInt(input.value, 10) : 1;

  if (isNaN(qtyVal) || qtyVal <= 0) {
    showToast('Por favor, informe uma quantidade válida!', 'error');
    return;
  }

  try {
    const res = await fetch('/api/cart/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: productId, quantity: qtyVal })
    });

    if (!res.ok) {
      const data = await res.json();
      showToast('Erro ao adicionar produto: ' + (data.error || 'Falha na requisição'), 'error');
      return;
    }

    // Recarrega o carrinho (atualiza badge do topo e abate estoque do catálogo visualmente)
    await loadCart();

    showToast(`<strong>${qtyVal} un</strong> de "${productName}" adicionado(s) ao carrinho!`, 'success');
  } catch (err) {
    showToast('Erro de conexão ao adicionar produto ao carrinho.', 'error');
  }
}

function renderProductsSelect(products) {
  const select = document.getElementById('select-cart-product');
  if (!select) return;

  select.innerHTML = '<option value="">-- Selecione um Produto --</option>';
  products.forEach(p => {
    const stockVal = p.stock_qty !== undefined && p.stock_qty !== null ? p.stock_qty : 0;
    select.innerHTML += `
      <option value="${p.id}">
        [${p.code}] ${p.name} (Estoque: ${stockVal} un | Caixa: máx ${p.max_qty_per_box || 1} un)
      </option>
    `;
  });
}

function renderProductsTable(products) {
  const tbody = document.getElementById('products-table-body');
  if (!tbody) return;

  if (products.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted);">Nenhum produto cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = products.map(p => {
    const uWeight = parseFloat(p.unit_weight !== undefined ? p.unit_weight : p.unit_weight_kg || 0);
    const uLen = p.unit_length !== undefined ? p.unit_length : p.unit_length_cm || 0;
    const uWid = p.unit_width !== undefined ? p.unit_width : p.unit_width_cm || 0;
    const uHei = p.unit_height !== undefined ? p.unit_height : p.unit_height_cm || 0;
    
    const bLen = p.box_length !== undefined ? p.box_length : p.box_length_cm || 0;
    const bWid = p.box_width !== undefined ? p.box_width : p.box_width_cm || 0;
    const bHei = p.box_height !== undefined ? p.box_height : p.box_height_cm || 0;
    const bWeight = parseFloat(p.box_weight !== undefined ? p.box_weight : p.box_empty_weight_kg || 0);
    const stockVal = p.stock_qty !== undefined && p.stock_qty !== null ? p.stock_qty : 0;

    return `
      <tr>
        <td><strong>${p.code}</strong></td>
        <td><span style="font-weight: 600; color: var(--text-secondary); font-size: 0.85rem;">${p.order_number || '-'}</span></td>
        <td>
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            ${p.image_url ? `<img src="${p.image_url}" style="width: 28px; height: 28px; object-fit: cover; border-radius: 4px;" onerror="this.style.display='none'">` : ''}
            <div>
              <strong>${p.name}</strong><br>
              <small style="color: ${Number(stockVal) <= 0 ? '#dc2626; font-weight: 700;' : 'var(--text-muted);'}">Estoque: ${stockVal} un</small>
            </div>
          </div>
        </td>
        <td>${uWeight.toFixed(3)} kg</td>
        <td>${uLen}x${uWid}x${uHei} cm</td>
        <td><span class="badge badge-quoted">${p.max_qty_per_box || 1} un</span></td>
        <td>${bLen}x${bWid}x${bHei} cm</td>
        <td>${bWeight.toFixed(3)} kg</td>
        <td>
          <div style="display: flex; gap: 0.35rem; flex-wrap: wrap;">
            <button class="btn btn-secondary btn-sm" onclick="openStockEntryModal(${p.id})" style="background: #ecfdf5; border: 1px solid #86efac; color: #15803d; font-weight: 700;">Lançar Estoque</button>
            <button class="btn btn-secondary btn-sm" onclick="editProduct(${p.id})">Editar</button>
            <button class="btn btn-danger btn-sm" onclick="deleteProduct(${p.id})">Excluir</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

/* ==========================================================================
   3. GESTÃO DO CARRINHO DE ENVIO (COLETIVO)
   ========================================================================== */
let currentCart = null;
let selectedCartItemIds = new Set();

function syncCartSelectionState(items) {
  const currentIds = new Set(items.map(i => i.id));
  items.forEach(i => {
    if (!selectedCartItemIds.has(i.id)) {
      selectedCartItemIds.add(i.id);
    }
  });
  selectedCartItemIds.forEach(id => {
    if (!currentIds.has(id)) {
      selectedCartItemIds.delete(id);
    }
  });
}

async function loadCart() {
  try {
    const res = await fetch('/api/cart');
    const data = await res.json();

    // Normaliza os dados do servidor (caso retorne um array simples ou objeto .items)
    const rawItems = Array.isArray(data) ? data : (data.items || []);
    
    currentCart = {
      items: rawItems.map(item => {
        const id = item.cart_item_id || item.id;
        const productName = item.name || item.product_name || 'Produto';
        const maxBox = item.max_qty_per_box || 1;
        const qty = item.quantity || 1;
        const estimatedVolumes = Math.ceil(qty / maxBox);
        const boxLength = item.box_length || item.box_length_cm || 0;
        const boxWidth = item.box_width || item.box_width_cm || 0;
        const boxHeight = item.box_height || item.box_height_cm || 0;

        return {
          id: id,
          product_id: item.product_id || item.id,
          code: item.code || 'PRD',
          product_name: productName,
          image_url: item.image_url || '/images/garrafa.png',
          quantity: qty,
          max_qty_per_box: maxBox,
          estimated_volumes: estimatedVolumes,
          box_length_cm: boxLength,
          box_width_cm: boxWidth,
          box_height_cm: boxHeight,
          unit_weight: item.unit_weight || 0,
          unit_length: item.unit_length || 0,
          unit_width: item.unit_width || 0,
          unit_height: item.unit_height || 0
        };
      })
    };

    syncCartSelectionState(currentCart.items);
    renderCartTable(currentCart);
    updateCartHeaderBadge(currentCart);

    // Re-renderizar catálogo para atualizar visualmente o estoque disponível abatido
    if (cachedProducts && cachedProducts.length > 0) {
      renderMyProductsCatalog(cachedProducts);
    }
  } catch (err) {
    console.error('Erro ao carregar carrinho:', err);
  }
}

function updateCartHeaderBadge(cart) {
  const badge = document.getElementById('cart-header-badge');
  if (!badge) return;

  const items = cart && cart.items ? cart.items : [];
  const totalUnits = items.reduce((acc, item) => acc + (item.quantity || 0), 0);

  if (totalUnits > 0) {
    badge.textContent = totalUnits;
    badge.style.display = 'inline-block';
  } else {
    badge.style.display = 'none';
  }
}

function toggleCartItemSelection(itemId, isChecked) {
  if (isChecked) {
    selectedCartItemIds.add(itemId);
  } else {
    selectedCartItemIds.delete(itemId);
  }

  const selectAllCb = document.getElementById('cart-select-all');
  if (selectAllCb && currentCart && currentCart.items) {
    selectAllCb.checked = currentCart.items.length > 0 && currentCart.items.every(i => selectedCartItemIds.has(i.id));
  }

  if (currentCart) renderCartTable(currentCart);
}

function toggleSelectAllCartItems(isChecked) {
  if (!currentCart || !currentCart.items) return;

  if (isChecked) {
    currentCart.items.forEach(i => selectedCartItemIds.add(i.id));
  } else {
    selectedCartItemIds.clear();
  }

  if (currentCart) renderCartTable(currentCart);
}

function renderCartTable(cart) {
  const tbody = document.getElementById('cart-table-body');
  if (!tbody) return;

  if (!cart || !cart.items || cart.items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 3rem 1rem;">
          <div style="font-size: 1.05rem; margin-bottom: 0.85rem; color: var(--text-secondary); font-weight: 600;">Nenhum produto adicionado ao carrinho de envio.</div>
          <button class="btn btn-primary" onclick="switchTab('tab-my-products')" style="font-weight: 700; padding: 0.6rem 1.25rem;">
            FAZER UM NOVO ENVIO
          </button>
        </td>
      </tr>`;
    document.getElementById('quotes-result-container')?.classList.add('hidden');
    return;
  }

  const selectAllCb = document.getElementById('cart-select-all');
  if (selectAllCb) {
    selectAllCb.checked = cart.items.length > 0 && cart.items.every(i => selectedCartItemIds.has(i.id));
  }

  tbody.innerHTML = cart.items.map(item => {
    const isChecked = selectedCartItemIds.has(item.id);
    const imgSrc = item.image_url || '/images/garrafa.png';
    const safeName = (item.product_name || 'Produto').replace(/'/g, "\\'");

    return `
      <tr style="${isChecked ? 'background-color: rgba(59, 130, 246, 0.03);' : 'opacity: 0.55;'}">
        <td style="text-align: center;">
          <input type="checkbox" class="cart-item-checkbox" data-id="${item.id}" ${isChecked ? 'checked' : ''} onchange="toggleCartItemSelection(${item.id}, this.checked)" style="cursor: pointer; width: 16px; height: 16px;">
        </td>
        <td style="text-align: center;">
          <img src="${imgSrc}" alt="${item.product_name}" onclick="openImagePreview('${imgSrc}', '${safeName}')" style="width: 44px; height: 44px; object-fit: cover; border-radius: 8px; border: 1px solid var(--border-color); cursor: pointer;" title="Clique para ampliar" onerror="this.src='/images/garrafa.png'">
        </td>
        <td><strong>${item.code}</strong></td>
        <td>
          <div style="font-weight: 700; color: var(--text-primary);">${item.product_name}</div>
        </td>
        <td>
          <div style="display: flex; align-items: center; gap: 0.4rem;">
            <input type="number" value="${item.quantity}" min="1" style="width: 68px; padding: 0.25rem 0.4rem; font-weight: 700;" onchange="updateCartItemQty(${item.id}, this.value)">
            <span style="font-size: 0.82rem; color: var(--text-muted);">un</span>
          </div>
        </td>
        <td>Caixa (${item.box_length_cm}x${item.box_width_cm}x${item.box_height_cm} cm)</td>
        <td><span class="badge badge-approved">${item.estimated_volumes} vol</span></td>
        <td style="text-align: center;">
          <button class="btn btn-danger btn-sm" onclick="removeCartItem(${item.id})" style="padding: 0.25rem 0.5rem; font-size: 0.78rem;">Remover</button>
        </td>
      </tr>
    `;
  }).join('');
}

async function updateCartItemQty(itemId, newQty) {
  try {
    await fetch(`/api/cart/items/${itemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: parseInt(newQty) })
    });
    await loadCart();
  } catch (err) {
    alert('Erro ao atualizar quantidade.');
  }
}

async function removeCartItem(itemId) {
  try {
    await fetch(`/api/cart/items/${itemId}`, { method: 'DELETE' });
    await loadCart();
  } catch (err) {
    alert('Erro ao remover item.');
  }
}

/* ==========================================================================
   4. COTAÇÃO DE FRETE
   ========================================================================== */
let selectedQuoteOption = null;

async function calculateFreight(e) {
  if (e) e.preventDefault();

  if (!currentCart || !currentCart.items || currentCart.items.length === 0) {
    showToast('Nenhum produto no carrinho para cotar o frete!', 'error');
    return;
  }

  const selectedItems = currentCart.items.filter(item => selectedCartItemIds.has(item.id));
  if (selectedItems.length === 0) {
    showToast('Selecione ao menos 1 produto na lista (marcando a caixa de seleção) para cotar o frete!', 'error');
    return;
  }

  const destCepInput = document.getElementById('input-dest-cep');
  const rawCep = destCepInput ? destCepInput.value.trim() : '';
  const destCep = rawCep.replace(/\D/g, '');

  if (!destCep || destCep.length < 8) {
    showToast('Informe um CEP de destino válido (com 8 dígitos) para cotar o frete!', 'error');
    if (destCepInput) destCepInput.focus();
    return;
  }

  const btn = document.getElementById('btn-calculate-freight');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Cotando frete...';
  }

  try {
    const res = await fetch('/api/shipments/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dest_cep: destCep })
    });

    const data = await res.json();

    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Calcular Frete';
    }

    if (!res.ok || data.error) {
      showToast('Erro na cotação: ' + (data.error || 'Falha ao cotar frete'), 'error');
      return;
    }

    renderQuotes(data.quotes, {
      total_packages: data.total_volumes,
      total_weight_kg: data.total_weight,
      packages: data.packages
    });

    showToast('Cotação de frete calculada com sucesso!', 'success');
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Calcular Frete';
    }
    showToast('Erro de comunicação ao cotar frete: ' + err.message, 'error');
  }
}

function renderQuotes(quotes, packageSummary) {
  const container = document.getElementById('quotes-result-container');
  const summaryText = document.getElementById('quote-summary-text');
  const grid = document.getElementById('quotes-grid');
  
  if (!container || !grid) return;
  container.classList.remove('hidden');

  const totalPackages = packageSummary?.total_packages || 0;
  const totalWeightKg = (packageSummary?.total_weight_kg || 0).toFixed(3);

  if (summaryText) {
    summaryText.innerHTML = `
      Cotação calculada para <strong>${totalPackages} volume(s)</strong> | 
      Peso Total: <strong>${totalWeightKg} kg</strong>
    `;
  }

  const showFinance = canCurrentUserSeeFinance();
  grid.innerHTML = (quotes || []).map((q, idx) => {
    const finalPrice = (q.final_price || 0).toFixed(2);
    const costPrice = (q.cost_price ?? q.raw_price ?? 0).toFixed(2);
    const markupPercent = q.markup_percent ?? 0;
    const deliveryDays = q.delivery_days ?? 0;

    return `
      <div class="quote-card ${idx === 0 ? 'selected' : ''}" onclick="selectQuoteCard(this, ${JSON.stringify(q).replace(/"/g, '&quot;')})">
        <div class="quote-carrier">${q.carrier || 'Transportadora'}</div>
        <div class="quote-service">${q.service || 'Serviço'}</div>
        ${showFinance ? `<div class="quote-price">R$ ${finalPrice}</div>` : ''}
        <div class="quote-details">
          <span>Prazo: <strong>${deliveryDays} dias úteis</strong></span>${(showFinance && currentRole === 'admin') ? `<br>
          <span style="font-size: 0.75rem; color: var(--text-muted);">Preço de Custo: R$ ${costPrice} (+${markupPercent}%)</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  if (quotes && quotes.length > 0) {
    selectedQuoteOption = quotes[0];
    const confirmBtn = document.getElementById('btn-confirm-quote-step');
    if (confirmBtn) confirmBtn.disabled = false;
  }
}

function selectQuoteCard(cardEl, quoteObj) {
  document.querySelectorAll('.quote-card').forEach(c => c.classList.remove('selected'));
  cardEl.classList.add('selected');
  selectedQuoteOption = quoteObj;
  const confirmBtn = document.getElementById('btn-confirm-quote-step');
  if (confirmBtn) confirmBtn.disabled = false;
}

/* --------------------------------------------------------------------------
   CONFIRMAÇÃO DO FRETE E AUTO-PREENCHIMENTO DO ENDEREÇO VIA VIACEP
   -------------------------------------------------------------------------- */
async function confirmQuoteStep() {
  if (!selectedQuoteOption) {
    showToast('Selecione uma opção de frete para continuar!', 'error');
    return;
  }

  const destCep = document.getElementById('input-dest-cep').value.trim();
  const addressSection = document.getElementById('section-destination-address');
  const finalCepInput = document.getElementById('final-input-cep');
  const badgeFreight = document.getElementById('badge-selected-freight');

  if (finalCepInput) finalCepInput.value = destCep;
  if (badgeFreight) {
    badgeFreight.textContent = canCurrentUserSeeFinance()
      ? `${selectedQuoteOption.carrier} (${selectedQuoteOption.service}) — R$ ${(selectedQuoteOption.final_price || 0).toFixed(2)}`
      : `${selectedQuoteOption.carrier} (${selectedQuoteOption.service})`;
  }

  if (addressSection) {
    addressSection.classList.remove('hidden');
    addressSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Buscar endereço automaticamente via ViaCEP
  await fetchAddressByCep(destCep);
}

function cancelAddressStep() {
  const addressSection = document.getElementById('section-destination-address');
  if (addressSection) addressSection.classList.add('hidden');
}

async function fetchAddressByCep(cep) {
  const cleanCep = (cep || '').replace(/\D/g, '');
  if (cleanCep.length !== 8) return;

  try {
    const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.erro) return;

    if (data.logradouro) document.getElementById('final-input-street').value = data.logradouro;
    if (data.bairro) document.getElementById('final-input-bairro').value = data.bairro;
    if (data.localidade) document.getElementById('final-input-city').value = data.localidade;
    if (data.uf) document.getElementById('final-input-uf').value = data.uf;

    showToast('Endereço autocompletado com sucesso pelo CEP!', 'success');
  } catch (err) {
    console.warn('Erro ao consultar ViaCEP:', err);
  }
}

function initFormEvents() {
  document.getElementById('btn-clear-cart')?.addEventListener('click', clearCart);
  document.getElementById('form-quote-freight')?.addEventListener('submit', calculateFreight);
  document.getElementById('btn-calculate-freight')?.addEventListener('click', calculateFreight);
}

async function clearCart() {
  if (!confirm('Deseja realmente limpar todos os produtos do carrinho de envio?')) return;
  try {
    const res = await fetch('/api/cart', { method: 'DELETE' });
    if (res.ok) {
      selectedCartItemIds.clear();
      showToast('Carrinho limpo com sucesso!', 'success');
      await loadCart();
    }
  } catch (err) {
    showToast('Erro ao limpar carrinho.', 'error');
  }
}

/* ==========================================================================
   5. GERAÇÃO DE REMESSA (COM ENDEREÇO COMPLETO)
   ========================================================================== */
async function confirmAndCreateShipment(e) {
  if (e) e.preventDefault();

  if (!selectedQuoteOption) {
    showToast('Por favor, selecione uma opção de frete antes de confirmar!', 'error');
    return;
  }

  const recipientName = document.getElementById('final-input-name').value.trim();
  const street = document.getElementById('final-input-street').value.trim();
  const number = document.getElementById('final-input-number').value.trim();
  const bairro = document.getElementById('final-input-bairro').value.trim();
  const city = document.getElementById('final-input-city').value.trim();
  const uf = document.getElementById('final-input-uf').value.trim();
  const complement = document.getElementById('final-input-complement').value.trim();
  const destCep = document.getElementById('final-input-cep').value.trim();

  if (!recipientName || !street || !number) {
    showToast('Preencha os campos obrigatórios do destinatário (Nome, Rua e Número)!', 'error');
    return;
  }

  const fullAddress = `${street}, nº ${number}${bairro ? ' - Bairro ' + bairro : ''}${complement ? ' (' + complement + ')' : ''}`;

  const selectedItems = (currentCart && currentCart.items)
    ? currentCart.items.filter(item => selectedCartItemIds.has(item.id))
    : [];

  if (selectedItems.length === 0) {
    showToast('Selecione ao menos 1 produto marcado no carrinho para gerar a remessa.', 'error');
    return;
  }

  const btn = document.getElementById('btn-confirm-shipment');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Gerando remessa...';
  }

  try {
    const activeClientId = (currentAuthUser && currentAuthUser.role === 'client')
      ? currentAuthUser.id
      : (typeof activeManagingClientId !== 'undefined' && activeManagingClientId ? activeManagingClientId : null);

    const billingSel = document.getElementById('flow-checkout-billing-select');
    const selectedOpt = billingSel && billingSel.selectedIndex >= 0 ? billingSel.options[billingSel.selectedIndex] : null;
    const billingClientId = selectedOpt ? parseInt(selectedOpt.value, 10) : activeClientId;
    const billingCnpj = selectedOpt ? (selectedOpt.getAttribute('data-cnpj') || '') : '';
    const billingName = selectedOpt ? (selectedOpt.getAttribute('data-name') || '') : '';

    const res = await fetch('/api/shipments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: activeClientId,
        billing_client_id: billingClientId,
        billing_cnpj: billingCnpj,
        billing_name: billingName,
        type: 'coletivo',
        recipient_name: recipientName,
        dest_cep: destCep,
        dest_address: fullAddress,
        dest_city: city,
        dest_state: uf,
        dest_number: number,
        dest_complement: complement,
        selected_carrier: selectedQuoteOption.carrier,
        selected_service: selectedQuoteOption.service,
        quoted_freight_cost: selectedQuoteOption.cost_price ?? selectedQuoteOption.raw_price ?? 0,
        markup_percent: selectedQuoteOption.markup_percent,
        fixed_fee: selectedQuoteOption.fixed_fee || 0,
        final_freight_price: selectedQuoteOption.final_price,
        delivery_days: selectedQuoteOption.delivery_days,
        cart_items: selectedItems.map(item => ({
          product_id: item.product_id,
          quantity: item.quantity
        }))
      })
    });

    const data = await res.json();

    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Finalizar e Gerar Remessa';
    }

    if (!res.ok) {
      showToast('Erro ao gerar remessa: ' + (data.error || 'Falha na requisição'), 'error');
      return;
    }

    showToast(`Remessa <strong>${data.code}</strong> gerada com sucesso!`, 'success');

    // Se marcou para salvar em "Meus Endereços", cadastra automaticamente no banco
    const chkSave = document.getElementById('chk-save-to-my-addresses');
    if (chkSave && chkSave.checked) {
      try {
        await fetch('/api/addresses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: recipientName,
            recipient_name: recipientName,
            cep: destCep,
            address: street,
            number: number,
            complement: complement,
            neighborhood: bairro,
            city: city,
            state: uf
          })
        });
        chkSave.checked = false;
        loadAddresses();
      } catch (saveErr) {
        console.warn('Erro ao salvar endereço em Meus Endereços:', saveErr);
      }
    }
    
    // Se enviou apenas alguns itens, remover do carrinho individualmente; se enviou todos, limpar carrinho
    const totalCartCount = currentCart ? currentCart.items.length : 0;
    if (selectedItems.length < totalCartCount) {
      for (const item of selectedItems) {
        await fetch(`/api/cart/items/${item.id}`, { method: 'DELETE' });
      }
    } else {
      await fetch('/api/cart', { method: 'DELETE' });
    }

    // Esconder seção de endereço
    cancelAddressStep();

    // Recarregar estoque de produtos, carrinho e remessas
    await loadProducts();
    await loadCart();
    await loadShipments();

    // Redirecionar para a aba de Gestão de Remessas
    switchTab('tab-shipments');
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Finalizar e Gerar Remessa';
    }
    showToast('Erro de comunicação ao gerar remessa: ' + err.message, 'error');
  }
}

/* ==========================================================================
   6. GESTÃO DE REMESSAS (CARDS COM LINHA DO TEMPO)
   ========================================================================== */
let allDetailedShipments = [];
window.allDetailedShipments = allDetailedShipments;
let lastFilteredShipments = [];
let lastFilteredIsActive = false;
const SHIPMENTS_PAGE_SIZE = 50;
let shipmentsVisibleCount = SHIPMENTS_PAGE_SIZE;

async function loadShipments() {
  const container = document.getElementById('shipments-cards-container');
  if (!container) return;

  try {
    const res = await fetch('/api/shipments?include_details=1');
    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      const serverMsg = (payload && payload.error) ? payload.error : `Erro HTTP ${res.status} ao carregar remessas.`;
      throw new Error(serverMsg);
    }

    if (!Array.isArray(payload)) {
      throw new Error((payload && payload.error) || 'Resposta inválida do servidor ao listar remessas.');
    }

    const detailedShipments = payload.map(entry => {
      if (entry && entry.shipment) {
        return {
          shipment: entry.shipment,
          items: Array.isArray(entry.items) ? entry.items : [],
          packages: Array.isArray(entry.packages) ? entry.packages : []
        };
      }
      return { shipment: entry, items: [], packages: [] };
    });

    window.cachedShipments = detailedShipments.map(d => d.shipment);

    if (detailedShipments.length === 0) {
      window.allDetailedShipments = [];
      populateShipmentClientFilter([]);
      populateShipmentProductFilter([]);
      const countBadge = document.getElementById('shipments-count-badge');
      if (countBadge) countBadge.textContent = '0 remessas';

      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 3rem 1.5rem;">
          <h3 style="color: var(--text-primary); font-weight: 700; margin-bottom: 0.25rem;">Nenhuma remessa gerada ainda</h3>
          <p style="color: var(--text-muted); font-size: 0.88rem;">Selecione seus produtos na aba 'Novo Envio', cote o frete e gere sua primeira remessa.</p>
        </div>
      `;
      return;
    }

    window.allDetailedShipments = detailedShipments;
    shipmentsVisibleCount = SHIPMENTS_PAGE_SIZE;
    populateShipmentClientFilter(detailedShipments);
    populateShipmentProductFilter(detailedShipments);
    filterShipments();
  } catch (err) {
    console.error('Erro ao carregar remessas:', err);
    container.innerHTML = `<div class="card" style="color: var(--danger);">Erro ao carregar remessas: ${escapeHtml(err.message || 'Falha de comunicação')}</div>`;
  }
}

function populateShipmentClientFilter(detailedShipments) {
  const select = document.getElementById('filter-shipment-client');
  if (!select) return;

  const currentVal = select.value;
  const clientsMap = new Map();

  // 1. Usar clientsList se já carregada
  if (Array.isArray(clientsList) && clientsList.length > 0) {
    clientsList.forEach(c => {
      if (c && c.id && c.name) {
        clientsMap.set(String(c.id), c.name);
      }
    });
  }

  // 2. Mesclar com clientes presentes nas remessas carregadas
  if (Array.isArray(detailedShipments)) {
    detailedShipments.forEach(({ shipment }) => {
      if (shipment && shipment.client_id && shipment.client_name) {
        clientsMap.set(String(shipment.client_id), shipment.client_name);
      }
    });
  }

  let html = '<option value="all">Todos os Clientes</option>';
  clientsMap.forEach((name, id) => {
    const count = Array.isArray(detailedShipments)
      ? detailedShipments.filter(d => String(d.shipment?.client_id) === String(id)).length
      : 0;
    const countBadge = count > 0 ? ` (${count})` : '';
    html += `<option value="${id}">${escapeHtml(name)}${countBadge}</option>`;
  });

  select.innerHTML = html;

  if (currentVal && clientsMap.has(currentVal)) {
    select.value = currentVal;
  } else {
    select.value = 'all';
  }
}

function populateShipmentProductFilter(detailedShipments) {
  const select = document.getElementById('filter-shipment-product');
  if (!select) return;

  const currentVal = select.value;
  const productsMap = new Map();

  if (Array.isArray(detailedShipments)) {
    detailedShipments.forEach(({ items }) => {
      if (!Array.isArray(items)) return;
      const seenInShip = new Set();
      items.forEach(it => {
        const key = String(it.product_id || it.product_code || it.product_name || '').trim();
        const label = String(it.product_name || it.product_code || '').trim();
        if (!key || !label) return;
        if (!productsMap.has(key)) {
          productsMap.set(key, { label, count: 0 });
        }
        if (!seenInShip.has(key)) {
          productsMap.get(key).count += 1;
          seenInShip.add(key);
        }
      });
    });
  }

  let html = '<option value="all">Todos os Produtos</option>';
  Array.from(productsMap.entries())
    .sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label))
    .forEach(([key, info]) => {
      html += `<option value="${escapeHtml(key)}">${escapeHtml(info.label)} (${info.count})</option>`;
    });

  select.innerHTML = html;

  if (currentVal && productsMap.has(currentVal)) {
    select.value = currentVal;
  } else {
    select.value = 'all';
  }
}
window.populateShipmentProductFilter = populateShipmentProductFilter;

function filterShipments() {
  if (!window.allDetailedShipments) return;

  const clientFilter = document.getElementById('filter-shipment-client')?.value || 'all';
  const statusFilter = document.getElementById('filter-shipment-status')?.value || 'all';
  const meFilter = document.getElementById('filter-shipment-me')?.value || 'all';
  const productFilter = document.getElementById('filter-shipment-product')?.value || 'all';
  const periodFilter = document.getElementById('filter-shipment-period')?.value || 'all';
  const searchFilter = (document.getElementById('filter-shipment-search')?.value || '').trim().toLowerCase();
  const countBadge = document.getElementById('shipments-count-badge');
  const btnClear = document.getElementById('btn-clear-shipment-filters');

  const isFilterActive =
    clientFilter !== 'all' ||
    statusFilter !== 'all' ||
    meFilter !== 'all' ||
    productFilter !== 'all' ||
    periodFilter !== 'all' ||
    searchFilter !== '';

  if (btnClear) {
    btnClear.style.display = isFilterActive ? 'inline-block' : 'none';
  }

  // Pré-calcula limites do filtro de período no horário de Brasília
  let periodStartTs = null;
  if (periodFilter !== 'all') {
    const now = new Date();
    const ymdBR = new Intl.DateTimeFormat('en-CA', { timeZone: BRASILIA_TZ }).format(now);
    const [brY, brM, brD] = ymdBR.split('-').map(Number);
    if (periodFilter === 'today') {
      periodStartTs = new Date(`${ymdBR}T00:00:00-03:00`).getTime();
    } else if (periodFilter === 'this_month') {
      const mStr = String(brM).padStart(2, '0');
      periodStartTs = new Date(`${brY}-${mStr}-01T00:00:00-03:00`).getTime();
    } else if (periodFilter === '7d') {
      periodStartTs = now.getTime() - 7 * 86400000;
    } else if (periodFilter === '30d') {
      periodStartTs = now.getTime() - 30 * 86400000;
    }
  }

  const filtered = window.allDetailedShipments.filter(({ shipment, items }) => {
    const s = shipment || {};

    // 1. Filtro por Cliente
    if (clientFilter !== 'all') {
      if (String(s.client_id) !== String(clientFilter)) {
        return false;
      }
    }

    // 2. Filtro por Status
    const meStatusForFilter = String(s.melhor_envio_status || '').toLowerCase();
    const hasShipError = Boolean(s.melhor_envio_error) || meStatusForFilter === 'error' || Boolean(s.nf_error);
    const isCorrectedShip = meStatusForFilter === 'corrigido' && !s.melhor_envio_error && !s.nf_error;

    if (statusFilter !== 'all') {
      const statusRaw = (s.status || 'em_aberto').toLowerCase();
      const isEmAberto = statusRaw === 'em_aberto';
      const isSeparacao = ['separacao', 'em_preparacao', 'draft', 'quoted'].includes(statusRaw);
      const isACaminho = ['a_caminho', 'dispatched'].includes(statusRaw);
      const isEntregue = ['entregue', 'delivered'].includes(statusRaw);
      const isDevolvido = statusRaw === 'devolvido';
      const isCancelado = statusRaw === 'cancelado';

      if (statusFilter === 'em_aberto' && !isEmAberto) return false;
      if (statusFilter === 'com_erro' && !hasShipError) return false;
      if (statusFilter === 'corrigido' && !isCorrectedShip) return false;
      if (statusFilter === 'preparacao' && !isSeparacao) return false;
      if (statusFilter === 'a_caminho' && !isACaminho) return false;
      if (statusFilter === 'entregue' && !isEntregue) return false;
      if (statusFilter === 'devolvido' && !isDevolvido) return false;
      if (statusFilter === 'cancelado' && !isCancelado) return false;
    }

    // 2B. Filtro por Status Melhor Envio
    if (meFilter !== 'all') {
      const hasMeOrder = Boolean(s.melhor_envio_order_id);
      if (meFilter === 'not_sent' && hasMeOrder) return false;
      if (meFilter === 'in_cart' && !(hasMeOrder && ['cart', 'pending', ''].includes(meStatusForFilter))) return false;
      if (meFilter === 'generated' && !(hasMeOrder && ['paid', 'released', 'generated', 'posted', 'delivered'].includes(meStatusForFilter))) return false;
      if (meFilter === 'error' && !hasShipError) return false;
      if (meFilter === 'corrigido' && !isCorrectedShip) return false;
    }

    // 2C. Filtro por Produto
    if (productFilter !== 'all') {
      const matchesProd = Array.isArray(items) && items.some(it =>
        String(it.product_id || it.product_code || it.product_name || '').trim() === String(productFilter)
      );
      if (!matchesProd) return false;
    }

    // 2D. Filtro por Período
    if (periodStartTs !== null) {
      const shipTs = getServerTimestamp(s.created_at);
      if (isNaN(shipTs) || shipTs < periodStartTs) return false;
    }

    // 3. Filtro por Termo de Busca (código, pedido, cliente, destinatário, CEP, CPF/CNPJ, NF, rastreio, produto)
    if (searchFilter) {
      const searchDigits = searchFilter.replace(/\D/g, '');
      const matchCode = (s.code || '').toLowerCase().includes(searchFilter);
      const matchExternalOrder = (s.external_order_id || '').toLowerCase().includes(searchFilter);
      const matchClient = (s.client_name || '').toLowerCase().includes(searchFilter);
      const matchRecipient = (s.recipient_name || '').toLowerCase().includes(searchFilter);
      const matchCep = (s.dest_cep || '').toLowerCase().includes(searchFilter) || (searchDigits && String(s.dest_cep || '').replace(/\D/g, '').includes(searchDigits));
      const matchDoc = (s.recipient_document || '').toLowerCase().includes(searchFilter) || (searchDigits && String(s.recipient_document || '').replace(/\D/g, '').includes(searchDigits));
      const matchNf = (s.nf_number || '').toLowerCase().includes(searchFilter);
      const matchCity = (s.dest_city || '').toLowerCase().includes(searchFilter);
      const matchState = (s.dest_state || '').toLowerCase().includes(searchFilter);
      const matchTracking = (s.tracking_code || '').toLowerCase().includes(searchFilter);
      const matchCarrier = (s.selected_carrier || '').toLowerCase().includes(searchFilter);
      const matchItems = Array.isArray(items) && items.some(it => 
        (it.product_name || '').toLowerCase().includes(searchFilter) || 
        (it.product_code || '').toLowerCase().includes(searchFilter)
      );

      if (!matchCode && !matchExternalOrder && !matchClient && !matchRecipient && !matchCep && !matchDoc && !matchNf && !matchCity && !matchState && !matchTracking && !matchCarrier && !matchItems) {
        return false;
      }
    }

    return true;
  });

  if (countBadge) {
    const total = window.allDetailedShipments.length;
    if (isFilterActive) {
      countBadge.textContent = `${filtered.length} de ${total} ${total === 1 ? 'remessa' : 'remessas'}`;
    } else {
      countBadge.textContent = `${filtered.length} ${filtered.length === 1 ? 'remessa' : 'remessas'}`;
    }
  }

  shipmentsVisibleCount = SHIPMENTS_PAGE_SIZE;
  renderShipmentCards(filtered, isFilterActive);
}

function clearShipmentFilters() {
  const clientSelect = document.getElementById('filter-shipment-client');
  const statusSelect = document.getElementById('filter-shipment-status');
  const meSelect = document.getElementById('filter-shipment-me');
  const productSelect = document.getElementById('filter-shipment-product');
  const periodSelect = document.getElementById('filter-shipment-period');
  const searchInput = document.getElementById('filter-shipment-search');

  if (clientSelect) clientSelect.value = 'all';
  if (statusSelect) statusSelect.value = 'all';
  if (meSelect) meSelect.value = 'all';
  if (productSelect) productSelect.value = 'all';
  if (periodSelect) periodSelect.value = 'all';
  if (searchInput) searchInput.value = '';

  filterShipments();
}

window.filterShipments = filterShipments;
window.clearShipmentFilters = clearShipmentFilters;
window.populateShipmentClientFilter = populateShipmentClientFilter;

function loadMoreShipments(showAll = false) {
  if (showAll) {
    shipmentsVisibleCount = lastFilteredShipments.length;
  } else {
    shipmentsVisibleCount += SHIPMENTS_PAGE_SIZE;
  }
  renderShipmentCards(lastFilteredShipments, lastFilteredIsActive);
}
window.loadMoreShipments = loadMoreShipments;

function renderShipmentCards(detailedShipments, isFiltered = false) {
  const container = document.getElementById('shipments-cards-container');
  if (!container) return;

  lastFilteredShipments = Array.isArray(detailedShipments) ? detailedShipments : [];
  lastFilteredIsActive = Boolean(isFiltered);

  if (!detailedShipments || detailedShipments.length === 0) {
    if (isFiltered) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 3rem 1.5rem;">
          <h3 style="color: var(--text-primary); font-weight: 700; margin-bottom: 0.35rem;">Nenhuma remessa encontrada</h3>
          <p style="color: var(--text-muted); font-size: 0.88rem; margin-bottom: 1.25rem;">Nenhuma remessa corresponde aos filtros de cliente, status ou busca selecionados.</p>
          <button type="button" class="btn btn-secondary btn-sm" onclick="clearShipmentFilters()">Limpar Filtros</button>
        </div>
      `;
    } else {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 3rem 1.5rem;">
          <h3 style="color: var(--text-primary); font-weight: 700; margin-bottom: 0.25rem;">Nenhuma remessa gerada ainda</h3>
          <p style="color: var(--text-muted); font-size: 0.88rem;">Selecione seus produtos na aba 'Novo Envio', cote o frete e gere sua primeira remessa.</p>
        </div>
      `;
    }
    return;
  }

  const visibleList = detailedShipments.slice(0, shipmentsVisibleCount);
  const remainingCount = detailedShipments.length - visibleList.length;

  const cardsHtml = visibleList.map(({ shipment, items, packages }) => {
    const s = shipment;
    const firstItem = items && items.length > 0 ? items[0] : null;
    const totalItemsCount = items ? items.reduce((acc, i) => acc + i.quantity, 0) : 0;

    const itemTitle = firstItem 
      ? (items.length === 1 ? firstItem.product_name : `${firstItem.product_name} (+${items.length - 1} item)`)
      : 'Itens da Remessa';

    const itemThumb = (firstItem && firstItem.image_url) ? firstItem.image_url : 'https://placehold.co/100x100?text=Produto';

    // Determinar Status e Etapas da Linha do Tempo
    let statusRaw = (s.status || 'em_aberto').toLowerCase();
    
    // Normalizar status
    let isEmAberto = statusRaw === 'em_aberto';
    let isSeparacao = ['separacao', 'em_preparacao', 'draft', 'quoted'].includes(statusRaw);
    let isACaminho = ['a_caminho', 'dispatched'].includes(statusRaw);
    let isEntregue = ['entregue', 'delivered'].includes(statusRaw);
    let isDevolvido = statusRaw === 'devolvido';
    let isCancelado = statusRaw === 'cancelado';

    let statusTitleText = 'Em preparação';
    let statusHeadlineText = 'Separação do pedido';
    let statusSubtitleText = 'Em breve, informaremos o horário em que vamos chegar no seu endereço.';

    if (isEmAberto) {
      statusTitleText = 'Em aberto';
      statusHeadlineText = 'Aguardando conferência e aprovação';
      statusSubtitleText = 'Nosso colaborador está conferindo os detalhes da sua remessa.';
    } else if (isACaminho) {
      statusTitleText = 'Em transporte';
      statusHeadlineText = `Chegará em ${s.delivery_days || 3} dias úteis`;
      statusSubtitleText = s.tracking_code 
        ? `Código de Rastreio: <strong>${s.tracking_code}</strong> | Despachado via ${s.selected_carrier || 'Transportadora'}` 
        : `Em transporte com a transportadora ${s.selected_carrier || ''}.`;
    } else if (isEntregue) {
      statusTitleText = 'Entregue';
      statusHeadlineText = 'Pedido Entregue no Destino';
      statusSubtitleText = 'Entregue com sucesso no endereço cadastrado.';
    } else if (isDevolvido) {
      statusTitleText = 'Devolvido ao remetente';
      statusHeadlineText = 'Encomenda devolvida ao remetente';
      statusSubtitleText = 'Insucesso na entrega ou retorno pela transportadora.';
    } else if (isCancelado) {
      statusTitleText = 'Cancelado';
      statusHeadlineText = 'Remessa cancelada';
      statusSubtitleText = s.cancel_reason ? `Motivo: ${escapeHtml(s.cancel_reason)}` : 'Remessa cancelada pelo administrador.';
    }

    const createdDate = s.created_at ? formatServerDateTime(s.created_at, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }, '') : '';

    let statusBadgeTopHTML = `<span style="font-size: 0.95rem; font-weight: 700; color: #d97706;">Em preparação</span>`;
    if (isEmAberto) {
      statusBadgeTopHTML = `<span style="font-size: 0.95rem; font-weight: 700; color: #d97706;">Em aberto</span>`;
    } else if (isACaminho) {
      statusBadgeTopHTML = `<span style="font-size: 0.95rem; font-weight: 700; color: #0284c7;">Em transporte</span>`;
    } else if (isEntregue) {
      statusBadgeTopHTML = `<span style="font-size: 0.95rem; font-weight: 700; color: #16a34a;">Entregue</span>`;
    } else if (isDevolvido) {
      statusBadgeTopHTML = `<span style="font-size: 0.92rem; font-weight: 800; color: #c2410c; background: #fff7ed; border: 1px solid #fdba74; padding: 0.16rem 0.55rem; border-radius: 6px;">Devolvido ao remetente</span>`;
    } else if (isCancelado) {
      statusBadgeTopHTML = `<span style="font-size: 0.92rem; font-weight: 800; color: #b91c1c; background: #fef2f2; border: 1px solid #fca5a5; padding: 0.16rem 0.55rem; border-radius: 6px;">Cancelado</span>`;
    }

    const isSelected = window.selectedShipmentIds && window.selectedShipmentIds.has(Number(s.id));
    const meStatus = String(s.melhor_envio_status || '').toLowerCase();
    const hasShippingError = Boolean(s.melhor_envio_error) || meStatus === 'error' || Boolean(s.nf_error);
    const isCorrectedStatus = meStatus === 'corrigido' && !hasShippingError;
    const errorTooltipText = s.melhor_envio_error || s.nf_error || 'Erro de dados/CEP no envio — clique em Ver Mais para corrigir.';

    let meBadgeHTML = '';
    let sharedStatusBadgeHTML = '';

    if (s.melhor_envio_order_id) {
      if (meStatus === 'canceled') {
        meBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; padding: 0.2rem 0.58rem; border-radius: 6px;">Cancelada ME</span>`;
      } else if (meStatus === 'undelivered') {
        meBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #c2410c; background: #fff7ed; border: 1px solid #fdba74; padding: 0.2rem 0.58rem; border-radius: 6px;">Devolvida ME</span>`;
      } else if (['generated', 'released', 'paid'].includes(meStatus)) {
        meBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #15803d; background: #ecfdf5; border: 1px solid #86efac; padding: 0.2rem 0.58rem; border-radius: 6px;">Etiqueta Oficial ME</span>`;
      } else if (meStatus === 'posted') {
        meBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #1d4ed8; background: #eff6ff; border: 1px solid #93c5fd; padding: 0.2rem 0.58rem; border-radius: 6px;">Postado ME</span>`;
      } else if (meStatus === 'delivered') {
        meBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #15803d; background: #dcfce7; border: 1px solid #86efac; padding: 0.2rem 0.58rem; border-radius: 6px;">Entregue ME</span>`;
      } else {
        meBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #b45309; background: #fffbeb; border: 1px solid #fcd34d; padding: 0.2rem 0.58rem; border-radius: 6px;">No Carrinho ME</span>`;
      }
    }

    // Selos de Erro e Corrigido ficam visíveis tanto para o Cliente (para corrigir) quanto para o Admin (para reenviar)
    if (hasShippingError) {
      sharedStatusBadgeHTML = `<span onclick="openShipmentDetailModal(${s.id}, true)" title="${escapeHtml(errorTooltipText)}" style="font-size: 0.74rem; font-weight: 800; color: #b91c1c; background: #fef2f2; border: 1px solid #fca5a5; padding: 0.2rem 0.58rem; border-radius: 6px; cursor: pointer;">Erro ME / Dados (clique p/ corrigir)</span>`;
    } else if (isCorrectedStatus) {
      sharedStatusBadgeHTML = `<span title="Endereço/dados corrigidos — pronto para nova tentativa de envio ao Melhor Envio" style="font-size: 0.74rem; font-weight: 800; color: #047857; background: #ecfdf5; border: 1px solid #6ee7b7; padding: 0.2rem 0.58rem; border-radius: 6px;">Corrigido • Pronto p/ Reenvio</span>`;
    }

    const nfStatus = String(s.nf_status || '').toLowerCase();
    const hasAuthorizedNf = nfStatus === 'autorizada' || (s.nf_key && String(s.nf_key).replace(/\D/g, '').length === 44 && nfStatus !== 'cancelada' && nfStatus !== 'rejeitada');
    let nfBadgeHTML = '';
    if (hasAuthorizedNf) {
      nfBadgeHTML = `<span title="${s.nf_key ? 'Chave: ' + escapeHtml(s.nf_key) : 'NF-e Autorizada'}" style="font-size: 0.74rem; font-weight: 800; color: #0369a1; background: #e0f2fe; border: 1px solid #7dd3fc; padding: 0.2rem 0.58rem; border-radius: 6px;">NF-e${s.nf_number ? ' #' + escapeHtml(s.nf_number) : ''} • Autorizada</span>`;
    } else if (s.bling_nfe_id) {
      if (nfStatus === 'rejeitada') {
        nfBadgeHTML = `<span title="${escapeHtml(s.nf_error || 'Rejeitada pela SEFAZ')}" style="font-size: 0.74rem; font-weight: 800; color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; padding: 0.2rem 0.58rem; border-radius: 6px; cursor: help;">NF-e Rejeitada</span>`;
      } else if (nfStatus === 'cancelada') {
        nfBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 700; color: #64748b; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 0.2rem 0.58rem; border-radius: 6px;">NF-e Cancelada</span>`;
      } else {
        nfBadgeHTML = `<span style="font-size: 0.74rem; font-weight: 800; color: #b45309; background: #fffbeb; border: 1px solid #fcd34d; padding: 0.2rem 0.58rem; border-radius: 6px;">NF-e${s.nf_number ? ' #' + escapeHtml(s.nf_number) : ''} • Pendente</span>`;
      }
    }

    const cardBorderLeft = isCancelado
      ? 'border-left: 5px solid #ef4444; background: #fffafa;'
      : (hasShippingError
        ? 'border-left: 5px solid #dc2626; background: #fffbfb;'
        : (isCorrectedStatus
          ? 'border-left: 5px solid #10b981;'
          : (isDevolvido
            ? 'border-left: 5px solid #ea580c;'
            : (isEmAberto ? 'border-left: 5px solid #f59e0b;' : ''))));

    return `
      <div class="shipment-card" style="${cardBorderLeft}${isSelected ? ' box-shadow: 0 0 0 2px #7c3aed;' : ''}">
        <!-- Top Bar: Checkbox + Status & Badge do Cliente à Esquerda | Código & Transportadora à Direita -->
        <div class="shipment-card-top-bar">
          <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
            <input type="checkbox" class="shipment-select-checkbox admin-only ${currentRole === 'admin' ? '' : 'hidden'}" data-shipment-id="${s.id}" ${isSelected ? 'checked' : ''} onchange="toggleShipmentSelection(${s.id}, this.checked)" style="width: 17px; height: 17px; cursor: pointer; accent-color: #59338f;" title="Selecionar remessa para ação em lote">
            ${statusBadgeTopHTML}

            <!-- Identificação do Cliente (Sem ícones, neutro) -->
            <span style="font-size: 0.82rem; font-weight: 600; color: #475569; background: #ffffff; border: 1px solid #cbd5e1; padding: 0.22rem 0.65rem; border-radius: 6px;">
              Cliente: <strong style="color: #0f172a;">${escapeHtml(s.client_name || 'Personaliza Brindes')}</strong>
            </span>
            ${(s.origin_channel === 'api_integration' || s.external_order_id) ? `
            <span style="font-size: 0.78rem; font-weight: 800; color: #59338f; background: #ffffff; border: 1px solid #cbd5e1; padding: 0.22rem 0.65rem; border-radius: 6px;">
              Integração API${s.external_order_id ? ' • Pedido #' + escapeHtml(s.external_order_id) : ''}
            </span>
            ` : ''}
            ${sharedStatusBadgeHTML}
            ${currentRole === 'admin' ? meBadgeHTML : ''}
            ${(currentRole === 'admin' || hasAuthorizedNf) ? nfBadgeHTML : ''}
            ${(isCancelado && s.stock_restored) ? `<span style="font-size: 0.72rem; font-weight: 700; color: #475569; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 0.18rem 0.55rem; border-radius: 6px;">Estoque estornado</span>` : ''}
          </div>

          <div style="display: flex; align-items: center; gap: 0.6rem; text-align: right; flex-wrap: wrap;">
            <span style="font-weight: 600; color: var(--text-muted); font-size: 0.82rem; font-family: monospace;">Código: ${s.code}</span>
            <span style="color: var(--text-muted);">|</span>
            <span style="color: var(--text-secondary); font-weight: 600; font-size: 0.85rem;">${s.selected_carrier} (${s.selected_service})</span>
          </div>
        </div>

        <!-- Grid do Card: Esquerda (Foto + Produto + Endereço Destino) | Direita (Timeline Compacta) -->
        <div class="shipment-card-grid">
          <!-- Coluna Esquerda: Foto + Dados + Endereço -->
          <div class="shipment-card-left-col">
            <img src="${itemThumb}" alt="Foto do Produto" class="shipment-product-thumb">
            <div class="shipment-info-details">
              <div class="shipment-product-title">
                ${itemTitle} <span style="font-weight: 400; color: var(--text-muted); font-size: 0.82rem;">(${totalItemsCount} un.)</span>
              </div>
              
              <!-- Bloco de Endereço de Destino -->
              <div class="shipment-address-block">
                <div><strong>${s.recipient_name || 'Destinatário não informado'}</strong></div>
                <div>${s.dest_address ? s.dest_address : 'Endereço não informado'}</div>
                <div>${s.dest_city || ''} ${s.dest_state ? '- ' + s.dest_state : ''} ${s.dest_cep ? '| CEP: ' + s.dest_cep : ''}</div>
                ${(isCancelado && s.cancel_reason) ? `<div style="margin-top: 0.3rem; color: #b91c1c; font-size: 0.78rem; font-weight: 600;">Motivo: ${escapeHtml(s.cancel_reason)}</div>` : ''}
              </div>

              <!-- Botões de Ação Inline (Fundo branco normal) -->
              <div style="display: flex; gap: 0.5rem; margin-top: 0.5rem; flex-wrap: wrap; align-items: center;">
                <button class="btn btn-secondary" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #ffffff; border: 1px solid #cbd5e1; color: #334155;" onclick="openShipmentDetailModal(${s.id})">Ver Mais / Detalhes</button>
                ${s.nf_url ? `<a href="${escapeHtml(s.nf_url)}" target="_blank" rel="noopener" class="btn btn-secondary" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #ecfdf5; border: 1px solid #86efac; color: #15803d; font-weight: 700; text-decoration: none;">Visualizar / Baixar NF</a>` : ''}
                ${(currentRole === 'admin' && !isCancelado) ? (
                  hasAuthorizedNf
                    ? `<button class="btn btn-secondary" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #f0f9ff; border: 1px solid #7dd3fc; color: #0369a1; font-weight: 700;" onclick="openBlingNfeModal(${s.id})">NF-e / Chave</button>`
                    : `<button class="btn btn-secondary" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #f5f3ff; border: 1px solid #c4b5fd; color: #59338f; font-weight: 700;" onclick="openBlingNfeModal(${s.id})">${s.bling_nfe_id ? 'NF Bling (Pendente)' : 'Emitir NF'}</button>`
                ) : ''}
                ${(currentRole === 'admin' && s.melhor_envio_label_url && !isCancelado) ? `<a href="${escapeHtml(s.melhor_envio_label_url)}" target="_blank" rel="noopener" class="btn btn-secondary" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #ecfdf5; border: 1px solid #86efac; color: #15803d; font-weight: 700; text-decoration: none;">Etiqueta Oficial ME (PDF)</a>` : ''}
                <button class="btn btn-secondary admin-only ${currentRole === 'admin' ? '' : 'hidden'}" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #ffffff; border: 1px solid ${isEmAberto ? '#f59e0b' : '#cbd5e1'}; color: ${isEmAberto ? '#b45309' : '#334155'}; font-weight: ${isEmAberto ? '800' : '600'};" onclick="openUpdateStatusModal(${s.id}, '${s.status}', '${s.tracking_code || ''}')">
                  ${isEmAberto ? 'Aprovar / Alterar Status (Admin)' : 'Atualizar Status (Admin)'}
                </button>
                ${(!isCancelado && !isEntregue) ? `<button class="btn btn-secondary admin-only ${currentRole === 'admin' ? '' : 'hidden'}" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; background: #ffffff; border: 1px solid #fca5a5; color: #b91c1c; font-weight: 700;" onclick="openCancelShipmentModal(${s.id})">Cancelar Remessa</button>` : ''}
              </div>
            </div>
          </div>

          <!-- Coluna Direita: Linha do Tempo Compacta -->
          <div class="shipment-timeline-compact">
            ${isCancelado ? `
              <div class="timeline-step-compact active">
                <div class="timeline-dot" style="background: #dc2626; box-shadow: 0 0 0 3px #fee2e2;"></div>
                <div class="timeline-step-compact-title" style="color: #b91c1c; font-weight: 800;">
                  Remessa Cancelada ${createdDate ? `<span style="font-weight: 400; font-size: 0.74rem; color: #94a3b8;">(criada em ${createdDate})</span>` : ''}
                </div>
                <div class="timeline-step-compact-subtext">${s.cancel_reason ? escapeHtml(s.cancel_reason) : 'Cancelada pelo administrador.'} ${s.stock_restored ? '• Itens devolvidos ao estoque.' : ''}</div>
              </div>
            ` : `
              <div class="timeline-step-compact ${isEmAberto ? 'active' : 'completed'}">
                <div class="timeline-dot" style="${isEmAberto ? 'background: #f59e0b; box-shadow: 0 0 0 3px #fef3c7;' : ''}"></div>
                <div class="timeline-step-compact-title" style="${isEmAberto ? 'color: #b45309; font-weight: 800;' : ''}">
                  Em aberto ${createdDate ? `<span style="font-weight: 400; font-size: 0.74rem; color: #94a3b8;">(${createdDate})</span>` : ''}
                </div>
                <div class="timeline-step-compact-subtext">${isEmAberto ? 'Aguardando conferência e aprovação da equipe.' : 'Pedido conferido e aprovado.'}</div>
              </div>

              <div class="timeline-step-compact ${isSeparacao ? 'active' : ((isACaminho || isEntregue || isDevolvido) ? 'completed' : '')}">
                <div class="timeline-dot"></div>
                <div class="timeline-step-compact-title">
                  Em preparação
                </div>
                <div class="timeline-step-compact-subtext">Separação do pedido no estoque.</div>
              </div>

              <div class="timeline-step-compact ${isACaminho ? 'active' : ((isEntregue || isDevolvido) ? 'completed' : '')}">
                <div class="timeline-dot"></div>
                <div class="timeline-step-compact-title">Em transporte</div>
                <div class="timeline-step-compact-subtext">
                  ${isACaminho || isEntregue || isDevolvido
                    ? (s.tracking_code ? `Rastreio: <strong style="color: #0f172a;">${s.tracking_code}</strong> (${s.selected_carrier})` : `Em transporte com a transportadora.`)
                    : 'Aguardando despacho pelo admin.'}
                </div>
              </div>

              ${isDevolvido ? `
                <div class="timeline-step-compact active">
                  <div class="timeline-dot" style="background: #ea580c; box-shadow: 0 0 0 3px #ffedd5;"></div>
                  <div class="timeline-step-compact-title" style="color: #c2410c; font-weight: 800;">Devolvido ao remetente</div>
                  <div class="timeline-step-compact-subtext">Insucesso na entrega ou retorno pela transportadora.</div>
                </div>
              ` : `
                <div class="timeline-step-compact step-entrega ${isEntregue ? 'active delivered' : ''}">
                  <div class="timeline-dot ${isEntregue ? 'dot-delivered' : ''}"></div>
                  <div class="timeline-step-compact-title ${isEntregue ? 'title-delivered' : ''}">Entregue</div>
                  <div class="timeline-step-compact-subtext">
                    ${isEntregue ? 'Pedido entregue no destino final.' : 'Aguardando entrega no endereço.'}
                  </div>
                </div>
              `}
            `}
          </div>
        </div>
      </div>
    `;
  }).join('');

  const loadMoreHtml = remainingCount > 0 ? `
    <div class="card" style="text-align: center; padding: 1.25rem; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.75rem;">
      <span style="font-size: 0.85rem; color: var(--text-muted);">
        Mostrando <strong>${visibleList.length}</strong> de <strong>${detailedShipments.length}</strong> remessas
      </span>
      <button type="button" class="btn btn-secondary btn-sm" style="background: #ffffff; border: 1px solid #cbd5e1; color: #334155;" onclick="loadMoreShipments(false)">
        Carregar mais ${Math.min(SHIPMENTS_PAGE_SIZE, remainingCount)}
      </button>
      <button type="button" class="btn btn-secondary btn-sm" style="background: #ffffff; border: 1px solid #cbd5e1; color: #334155;" onclick="loadMoreShipments(true)">
        Mostrar todas (${detailedShipments.length})
      </button>
    </div>
  ` : '';

  container.innerHTML = cardsHtml + loadMoreHtml;
  if (typeof updateShipmentsBulkToolbar === 'function') {
    updateShipmentsBulkToolbar();
  }
}

/* --------------------------------------------------------------------------
   AÇÕES EM LOTE & INTEGRAÇÃO OFICIAL MELHOR ENVIO (PLANO A + PLANO B)
   -------------------------------------------------------------------------- */
window.selectedShipmentIds = window.selectedShipmentIds || new Set();
let meBatchCancelRequested = false;
let meBatchIsRunning = false;

function getVisibleShipmentIds() {
  const visible = (lastFilteredShipments || []).slice(0, shipmentsVisibleCount);
  return visible.map(d => Number(d.shipment && d.shipment.id)).filter(n => !isNaN(n) && n > 0);
}

function updateShipmentsBulkToolbar() {
  const countEl = document.getElementById('shipments-selected-count');
  const clearBtn = document.getElementById('btn-clear-shipment-selection');
  const selectAllFilteredBtn = document.getElementById('btn-select-all-filtered');
  const chkVisible = document.getElementById('chk-select-all-visible');

  const selectedCount = window.selectedShipmentIds.size;
  if (countEl) {
    countEl.textContent = `${selectedCount} ${selectedCount === 1 ? 'selecionada' : 'selecionadas'}`;
  }
  if (clearBtn) {
    clearBtn.style.display = selectedCount > 0 ? 'inline-block' : 'none';
  }
  if (selectAllFilteredBtn) {
    const filteredTotal = Array.isArray(lastFilteredShipments) ? lastFilteredShipments.length : 0;
    selectAllFilteredBtn.textContent = filteredTotal > 0
      ? `Selecionar todas filtradas (${filteredTotal})`
      : 'Selecionar todas filtradas';
  }
  if (chkVisible) {
    const visIds = getVisibleShipmentIds();
    chkVisible.checked = visIds.length > 0 && visIds.every(id => window.selectedShipmentIds.has(id));
  }
}

function toggleShipmentSelection(shipmentId, checked) {
  const id = Number(shipmentId);
  if (checked) window.selectedShipmentIds.add(id);
  else window.selectedShipmentIds.delete(id);

  // Atualizar borda visual do card sem precisar re-renderizar toda a lista
  const cb = document.querySelector(`.shipment-select-checkbox[data-shipment-id="${id}"]`);
  const card = cb ? cb.closest('.shipment-card') : null;
  if (card) {
    card.style.boxShadow = checked ? '0 0 0 2px #7c3aed' : '';
  }
  updateShipmentsBulkToolbar();
}

function toggleSelectAllVisibleShipments(checked) {
  const visIds = getVisibleShipmentIds();
  visIds.forEach(id => {
    if (checked) window.selectedShipmentIds.add(id);
    else window.selectedShipmentIds.delete(id);
  });
  document.querySelectorAll('.shipment-select-checkbox').forEach(cb => {
    const id = Number(cb.getAttribute('data-shipment-id'));
    const isSel = window.selectedShipmentIds.has(id);
    cb.checked = isSel;
    const card = cb.closest('.shipment-card');
    if (card) card.style.boxShadow = isSel ? '0 0 0 2px #7c3aed' : '';
  });
  updateShipmentsBulkToolbar();
}

function selectBatchShipments(customQty) {
  const inputEl = document.getElementById('input-select-batch-qty');
  const parsed = parseInt(customQty !== undefined ? customQty : (inputEl ? inputEl.value : 50), 10);
  const qty = (!isNaN(parsed) && parsed > 0) ? parsed : 50;

  const list = Array.isArray(lastFilteredShipments) ? lastFilteredShipments : [];
  if (list.length === 0) {
    return showToast('Nenhuma remessa disponível no filtro atual.', 'warning');
  }

  window.selectedShipmentIds.clear();
  const targetSlice = list.slice(0, qty);
  targetSlice.forEach(d => {
    if (d && d.shipment && d.shipment.id) {
      window.selectedShipmentIds.add(Number(d.shipment.id));
    }
  });

  document.querySelectorAll('.shipment-select-checkbox').forEach(cb => {
    const id = Number(cb.getAttribute('data-shipment-id'));
    const isSel = window.selectedShipmentIds.has(id);
    cb.checked = isSel;
    const card = cb.closest('.shipment-card');
    if (card) card.style.boxShadow = isSel ? '0 0 0 2px #7c3aed' : '';
  });

  updateShipmentsBulkToolbar();
  showToast(`${window.selectedShipmentIds.size} remessa(s) selecionada(s) em lote!`, 'info');
}

function selectAllFilteredShipments() {
  (lastFilteredShipments || []).forEach(d => {
    if (d && d.shipment && d.shipment.id) {
      window.selectedShipmentIds.add(Number(d.shipment.id));
    }
  });
  document.querySelectorAll('.shipment-select-checkbox').forEach(cb => {
    const id = Number(cb.getAttribute('data-shipment-id'));
    const isSel = window.selectedShipmentIds.has(id);
    cb.checked = isSel;
    const card = cb.closest('.shipment-card');
    if (card) card.style.boxShadow = isSel ? '0 0 0 2px #7c3aed' : '';
  });
  updateShipmentsBulkToolbar();
  showToast(`${window.selectedShipmentIds.size} remessa(s) selecionada(s) para ação em lote!`, 'info');
}

function clearShipmentSelection() {
  window.selectedShipmentIds.clear();
  document.querySelectorAll('.shipment-select-checkbox').forEach(cb => {
    cb.checked = false;
    const card = cb.closest('.shipment-card');
    if (card) card.style.boxShadow = '';
  });
  updateShipmentsBulkToolbar();
}

window.toggleShipmentSelection = toggleShipmentSelection;
window.toggleSelectAllVisibleShipments = toggleSelectAllVisibleShipments;
window.selectBatchShipments = selectBatchShipments;
window.selectAllFilteredShipments = selectAllFilteredShipments;
window.clearShipmentSelection = clearShipmentSelection;
window.updateShipmentsBulkToolbar = updateShipmentsBulkToolbar;

document.getElementById('input-select-batch-qty')?.addEventListener('input', (e) => {
  const v = parseInt(e.target.value, 10);
  const btn = document.getElementById('btn-select-batch-qty');
  if (btn) btn.textContent = (!isNaN(v) && v > 0) ? `Selecionar ${v}` : 'Selecionar lote';
});

// --- Modal Alterar Status em Lote ---
function openBulkStatusModal() {
  if (currentRole !== 'admin') return showToast('Acesso restrito ao administrador.', 'warning');
  const ids = Array.from(window.selectedShipmentIds);
  if (ids.length === 0) {
    return showToast('Selecione ao menos uma remessa usando as caixas de seleção.', 'warning');
  }
  const summaryEl = document.getElementById('bulk-status-summary');
  if (summaryEl) {
    summaryEl.innerHTML = `Você selecionou <strong>${ids.length} ${ids.length === 1 ? 'remessa' : 'remessas'}</strong> para atualização simultânea.`;
  }
  openModal('modal-bulk-status');
}

async function confirmBulkStatusUpdate() {
  const ids = Array.from(window.selectedShipmentIds);
  const status = document.getElementById('bulk-status-select')?.value;
  const btn = document.getElementById('btn-confirm-bulk-status');
  if (!ids.length || !status) return;

  if (btn) { btn.disabled = true; btn.textContent = 'Atualizando...'; }
  try {
    const res = await fetch('/api/shipments/bulk-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_ids: ids, status })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar status em lote.');

    showToast(data.message || 'Status atualizado em lote!', 'success');
    closeModal('modal-bulk-status');
    clearShipmentSelection();
    await loadShipments();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
  } catch (err) {
    showToast(err.message || 'Erro ao atualizar status em lote.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Aplicar em Lote'; }
  }
}
window.openBulkStatusModal = openBulkStatusModal;
window.confirmBulkStatusUpdate = confirmBulkStatusUpdate;

// --- Modal Melhor Envio em Lote (Plano A + Plano B) ---
function toggleMeBatchInvoiceInput() {
  const nonComm = document.getElementById('me-batch-non-commercial')?.checked;
  const wrap = document.getElementById('me-batch-invoice-wrap');
  if (wrap) wrap.style.display = nonComm ? 'none' : 'block';
}
window.toggleMeBatchInvoiceInput = toggleMeBatchInvoiceInput;

function closeMelhorEnvioBatchModal() {
  if (meBatchIsRunning) {
    meBatchCancelRequested = true;
  }
  closeModal('modal-melhor-envio-batch');
}
window.closeMelhorEnvioBatchModal = closeMelhorEnvioBatchModal;

function cancelMelhorEnvioBatch() {
  meBatchCancelRequested = true;
  showToast('Interrompendo após concluir o bloco atual...', 'info');
}
window.cancelMelhorEnvioBatch = cancelMelhorEnvioBatch;

function refreshMeBatchSelectionCounts() {
  const ids = Array.from(window.selectedShipmentIds);
  const byId = new Map((window.allDetailedShipments || []).map(d => [Number(d.shipment.id), d.shipment]));
  let linked = 0;
  let pending = 0;
  ids.forEach(id => {
    const s = byId.get(id);
    if (s && s.melhor_envio_order_id && s.melhor_envio_status !== 'canceled') linked += 1;
    else pending += 1;
  });

  const elTot = document.getElementById('me-batch-count-total');
  const elPen = document.getElementById('me-batch-count-pending');
  const elLnk = document.getElementById('me-batch-count-linked');
  if (elTot) elTot.textContent = String(ids.length);
  if (elPen) elPen.textContent = String(pending);
  if (elLnk) elLnk.textContent = String(linked);
}

function toggleMeBatchAutoNfe() {
  const autoChk = document.getElementById('me-batch-auto-emit-nfe');
  const nonCommChk = document.getElementById('me-batch-non-commercial');
  const invWrap = document.getElementById('me-batch-invoice-wrap');
  const isAuto = Boolean(autoChk && autoChk.checked);
  if (nonCommChk) {
    if (isAuto) {
      nonCommChk.checked = false;
      nonCommChk.disabled = true;
    } else {
      nonCommChk.disabled = false;
    }
  }
  if (invWrap) {
    invWrap.style.display = (!isAuto && nonCommChk && !nonCommChk.checked) ? 'block' : 'none';
  }
}
window.toggleMeBatchAutoNfe = toggleMeBatchAutoNfe;

async function openMelhorEnvioBatchModal(focusMode = 'cart') {
  if (currentRole !== 'admin') return showToast('Acesso restrito ao administrador.', 'warning');
  const ids = Array.from(window.selectedShipmentIds);
  if (ids.length === 0) {
    return showToast('Selecione ao menos uma remessa primeiro (ou clique em "Selecionar todas filtradas").', 'warning');
  }

  const titleEl = document.getElementById('me-batch-modal-title');
  if (titleEl) {
    titleEl.textContent = focusMode === 'checkout'
      ? 'Pagar (Saldo ME) & Imprimir Etiquetas Oficiais'
      : 'Enviar Remessas em Lote — Carrinho Melhor Envio';
  }

  const progressBox = document.getElementById('me-batch-progress-box');
  const resultBox = document.getElementById('me-batch-result-box');
  if (progressBox) progressBox.style.display = 'none';
  if (resultBox) { resultBox.style.display = 'none'; resultBox.innerHTML = ''; }

  refreshMeBatchSelectionCounts();
  openModal('modal-melhor-envio-batch');

  const banner = document.getElementById('me-batch-account-banner');
  if (banner) {
    banner.style.background = '#f8fafc';
    banner.style.borderColor = '#e2e8f0';
    banner.innerHTML = 'Consultando conexão, saldo e serviços no Melhor Envio...';
  }

  try {
    const res = await fetch('/api/settings/melhor-envio/account');
    const acc = await res.json();

    const cartLink = document.getElementById('link-me-open-cart');
    if (cartLink && acc.cart_url) cartLink.href = acc.cart_url;

    // Popular select de serviços dinamicamente com o retorno oficial da conta
    const svcSelect = document.getElementById('me-batch-service-select');
    if (svcSelect && Array.isArray(acc.services) && acc.services.length > 0) {
      const currentDefault = acc.default_service_id || 'auto';
      svcSelect.innerHTML = `<option value="auto">Automático (Mais barato disponível)</option>` +
        acc.services.map(s => `<option value="${s.id}">${escapeHtml(s.company ? s.company + ' — ' : '')}${escapeHtml(s.name)} (ID ${s.id})</option>`).join('');
      svcSelect.value = currentDefault;
    }

    const nonCommChk = document.getElementById('me-batch-non-commercial');
    if (nonCommChk && acc.non_commercial !== undefined) {
      nonCommChk.checked = Boolean(acc.non_commercial);
      toggleMeBatchInvoiceInput();
    }

    const autoNfeChk = document.getElementById('me-batch-auto-emit-nfe');
    const autoNfeHint = document.getElementById('me-batch-auto-nfe-hint');
    const autoNfeBox = document.getElementById('me-batch-auto-nfe-box');
    if (autoNfeChk) {
      if (acc.bling_ready) {
        autoNfeChk.disabled = false;
        autoNfeChk.checked = Boolean(acc.bling_auto_emit_before_me_cart);
        if (autoNfeHint) {
          autoNfeHint.textContent = `Bling ativo (${acc.bling_natureza_label || 'Remessa de Brinde'}) — emite a NF-e, anexa a chave de 44 dígitos na etiqueta e libera o DANFE (PDF).`;
        }
        if (autoNfeBox) {
          autoNfeBox.style.opacity = '1';
        }
      } else {
        autoNfeChk.checked = false;
        autoNfeChk.disabled = true;
        if (autoNfeHint) {
          autoNfeHint.textContent = 'Conecte o Bling e selecione a Natureza de Operação em Configurações → Bling para ativar a emissão automática.';
        }
        if (autoNfeBox) {
          autoNfeBox.style.opacity = '0.7';
        }
      }
      toggleMeBatchAutoNfe();
    }

    const unitValInput = document.getElementById('me-batch-unit-value');
    if (unitValInput && acc.default_declared_unit_value !== undefined && acc.default_declared_unit_value !== null) {
      unitValInput.value = Number(acc.default_declared_unit_value).toFixed(2);
    }

    if (banner) {
      const envLabel = acc.env === 'sandbox' ? 'Sandbox' : 'Produção';
      if (acc.connected) {
        const balFmt = (Number(acc.balance) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        let html = `<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
          <span style="color:#15803d; font-weight:800;">● Melhor Envio Conectado (${envLabel})</span>
          <span style="color:#0f172a; font-weight:700;">Saldo na Carteira ME: <strong style="color:#15803d;">${balFmt}</strong></span>
        </div>`;
        if (!acc.sender_ready && acc.sender_warning) {
          html += `<div style="margin-top:0.45rem; color:#b45309; font-weight:600;">⚠ ${escapeHtml(acc.sender_warning)} <a href="#" onclick="closeMelhorEnvioBatchModal(); switchTab('settings'); return false;" style="color:#59338f; text-decoration:underline; font-weight:800;">Ir para Configurações</a></div>`;
        }
        banner.style.background = acc.sender_ready ? '#ecfdf5' : '#fffbeb';
        banner.style.borderColor = acc.sender_ready ? '#86efac' : '#fcd34d';
        banner.innerHTML = html;
      } else {
        banner.style.background = '#fef2f2';
        banner.style.borderColor = '#fecaca';
        banner.innerHTML = `<div style="color:#b91c1c; font-weight:700;">✕ ${escapeHtml(acc.error || 'Token do Melhor Envio inválido ou desconectado.')}</div>
          <div style="margin-top:0.3rem; font-size:0.76rem; color:#7f1d1d;">Atualize o Bearer Token e os Dados do Remetente em <a href="#" onclick="closeMelhorEnvioBatchModal(); switchTab('settings'); return false;" style="color:#b91c1c; text-decoration:underline; font-weight:800;">Configurações → Melhor Envio</a>.</div>`;
      }
    }
  } catch (err) {
    if (banner) {
      banner.style.background = '#fef2f2';
      banner.style.borderColor = '#fecaca';
      banner.innerHTML = `<span style="color:#b91c1c; font-weight:700;">Erro ao consultar conta Melhor Envio: ${escapeHtml(err.message)}</span>`;
    }
  }
}
window.openMelhorEnvioBatchModal = openMelhorEnvioBatchModal;

function setMeBatchButtonsDisabled(disabled) {
  ['btn-me-send-cart', 'btn-me-checkout-print', 'btn-me-print-only'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = disabled;
  });
  const cancelBtn = document.getElementById('btn-me-cancel-batch');
  if (cancelBtn) cancelBtn.style.display = disabled ? 'inline-block' : 'none';
}

async function runMelhorEnvioSendToCart() {
  const ids = Array.from(window.selectedShipmentIds);
  if (ids.length === 0) return showToast('Nenhuma remessa selecionada.', 'warning');

  const serviceId = document.getElementById('me-batch-service-select')?.value || 'auto';
  const autoEmitNfe = Boolean(document.getElementById('me-batch-auto-emit-nfe')?.checked);
  const nonCommercial = autoEmitNfe ? false : (document.getElementById('me-batch-non-commercial')?.checked !== false);
  const invoiceKey = (document.getElementById('me-batch-invoice-key')?.value || '').replace(/\D/g, '');
  const unitaryValue = parseFloat(document.getElementById('me-batch-unit-value')?.value) || 10.0;
  const forceResend = Boolean(document.getElementById('me-batch-force-resend')?.checked);

  if (!autoEmitNfe && !nonCommercial && invoiceKey.length !== 44) {
    return showToast('Informe uma Chave NF-e válida de 44 dígitos, ative a emissão automática Bling ou marque "Declaração de Conteúdo".', 'warning');
  }

  meBatchIsRunning = true;
  meBatchCancelRequested = false;
  setMeBatchButtonsDisabled(true);

  const progressBox = document.getElementById('me-batch-progress-box');
  const progressBar = document.getElementById('me-batch-progress-bar');
  const progressText = document.getElementById('me-batch-progress-text');
  const progressPct = document.getElementById('me-batch-progress-pct');
  const progressStats = document.getElementById('me-batch-progress-stats');
  const resultBox = document.getElementById('me-batch-result-box');

  if (progressBox) progressBox.style.display = 'block';
  if (resultBox) { resultBox.style.display = 'none'; resultBox.innerHTML = ''; }

  const CHUNK_SIZE = autoEmitNfe ? 5 : 15;
  let processed = 0;
  let totalSent = 0;
  let totalSkipped = 0;
  let totalFailed = 0;
  let totalNfEmitted = 0;
  let totalNfReused = 0;
  const failedItems = [];
  const danfeItems = [];
  let cartUrl = 'https://melhorenvio.com.br/carrinho';
  let fatalError = null;

  try {
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      if (meBatchCancelRequested) break;
      const chunk = ids.slice(i, i + CHUNK_SIZE);

      if (progressText) {
        progressText.textContent = autoEmitNfe
          ? `Emitindo NF-e no Bling e enviando bloco ${Math.floor(i / CHUNK_SIZE) + 1} de ${Math.ceil(ids.length / CHUNK_SIZE)} (${processed}/${ids.length})...`
          : `Enviando bloco ${Math.floor(i / CHUNK_SIZE) + 1} de ${Math.ceil(ids.length / CHUNK_SIZE)} (${processed}/${ids.length})...`;
      }

      const res = await fetch('/api/shipments/melhor-envio/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipment_ids: chunk,
          service_id: serviceId,
          non_commercial: nonCommercial,
          invoice_key: invoiceKey,
          unitary_value: unitaryValue,
          force_resend: forceResend,
          auto_emit_nfe: autoEmitNfe
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        fatalError = data.error || `Erro HTTP ${res.status} ao enviar ao carrinho Melhor Envio.`;
        break;
      }

      if (data.cart_url) cartUrl = data.cart_url;
      totalSent += Number(data.sent || 0);
      totalSkipped += Number(data.skipped || 0);
      totalFailed += Number(data.failed || 0);
      totalNfEmitted += Number(data.nf_emitted || 0);
      totalNfReused += Number(data.nf_reused || 0);
      processed += chunk.length;

      if (Array.isArray(data.results)) {
        data.results.filter(r => r.status === 'error').forEach(r => failedItems.push(r));
        data.results.filter(r => r.nf_url).forEach(r => danfeItems.push({ code: r.code, nf_number: r.nf_number, nf_url: r.nf_url }));
      }

      const pct = Math.min(100, Math.round((processed / ids.length) * 100));
      if (progressBar) progressBar.style.width = `${pct}%`;
      if (progressPct) progressPct.textContent = `${pct}%`;
      if (progressStats) {
        const nfStatsPart = autoEmitNfe
          ? `NFs emitidas: <strong style="color:#59338f;">${totalNfEmitted}</strong>${totalNfReused > 0 ? ` (${totalNfReused} reaproveitadas)` : ''} &nbsp;|&nbsp; `
          : '';
        progressStats.innerHTML = `${nfStatsPart}Enviadas ao carrinho: <strong style="color:#15803d;">${totalSent}</strong> &nbsp;|&nbsp; Já estavam no ME: <strong>${totalSkipped}</strong> &nbsp;|&nbsp; Falhas: <strong style="color:#dc2626;">${totalFailed}</strong>`;
      }
    }

    await loadShipments();
    refreshMeBatchSelectionCounts();

    if (progressText) {
      progressText.textContent = fatalError
        ? 'Envio interrompido por erro de configuração'
        : (meBatchCancelRequested ? 'Envio interrompido pelo usuário' : 'Envio ao Carrinho Melhor Envio concluído!');
    }

    if (resultBox) {
      resultBox.style.display = 'block';
      if (fatalError) {
        resultBox.innerHTML = `<div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:0.75rem; color:#b91c1c; font-size:0.82rem; font-weight:600;">${escapeHtml(fatalError)}</div>`;
      } else {
        const errorsListHtml = failedItems.length > 0 ? `
          <details style="margin-top:0.6rem;">
            <summary style="cursor:pointer; font-weight:700; color:#b91c1c; font-size:0.78rem;">Ver detalhes das ${failedItems.length} falha(s)</summary>
            <div style="max-height:140px; overflow-y:auto; margin-top:0.4rem; background:#fff; border:1px solid #fecaca; border-radius:6px; padding:0.5rem; font-size:0.75rem;">
              ${failedItems.slice(0, 50).map(f => `<div style="margin-bottom:0.25rem;"><strong>${escapeHtml(f.code || '#' + f.id)}:</strong> ${escapeHtml(f.error)}</div>`).join('')}
            </div>
          </details>
        ` : '';

        const danfeListHtml = danfeItems.length > 0 ? `
          <div style="margin-top:0.65rem; background:#ffffff; border:1px solid #c4b5fd; border-radius:8px; padding:0.6rem 0.75rem;">
            <div style="font-size:0.78rem; font-weight:800; color:#59338f; margin-bottom:0.35rem;">
              DANFEs (PDF) disponíveis para baixar (${danfeItems.length}):
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; max-height:110px; overflow-y:auto;">
              ${danfeItems.map(d => `<a href="${escapeHtml(d.nf_url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="background:#f5f3ff; border:1px solid #c4b5fd; color:#59338f; font-size:0.73rem; font-weight:700; text-decoration:none; padding:0.25rem 0.55rem;">${escapeHtml(d.code)}${d.nf_number ? ' (NF #' + escapeHtml(d.nf_number) + ')' : ''} ↗</a>`).join('')}
            </div>
          </div>
        ` : '';

        const nfSummaryText = autoEmitNfe
          ? ` | ${totalNfEmitted} NF-e(s) emitida(s)${totalNfReused > 0 ? ` (+${totalNfReused} reaproveitada(s))` : ''}`
          : '';

        resultBox.innerHTML = `
          <div style="background:#ecfdf5; border:1px solid #86efac; border-radius:8px; padding:0.85rem; font-size:0.82rem;">
            <div style="font-weight:800; color:#15803d; margin-bottom:0.35rem;">
              ✓ Lote processado: ${totalSent} adicionada(s) ao Carrinho ME${nfSummaryText}, ${totalSkipped} já vinculada(s), ${totalFailed} falha(s).
            </div>
            <div style="color:#334155; font-size:0.78rem; margin-bottom:0.6rem;">
              <strong>Plano A:</strong> abra o carrinho no site do Melhor Envio para pagar via Pix/Carteira e baixar o PDF único.<br>
              <strong>Plano B:</strong> se já tiver saldo no Melhor Envio, clique no botão verde <strong>"2. Pagar (Saldo ME) & Gerar PDF"</strong> abaixo.
            </div>
            <a href="${escapeHtml(cartUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="text-decoration:none; font-weight:700;">
              Abrir Carrinho no Melhor Envio agora ↗
            </a>
            ${danfeListHtml}
            ${errorsListHtml}
          </div>
        `;
      }
    }
  } catch (err) {
    showToast('Erro durante envio em lote: ' + err.message, 'error');
  } finally {
    meBatchIsRunning = false;
    setMeBatchButtonsDisabled(false);
  }
}
window.runMelhorEnvioSendToCart = runMelhorEnvioSendToCart;

async function runMelhorEnvioCheckoutAndPrint(mode = 'checkout_and_print') {
  const ids = Array.from(window.selectedShipmentIds);
  if (ids.length === 0) return showToast('Nenhuma remessa selecionada.', 'warning');

  if (mode === 'checkout_and_print') {
    const ok = confirm(`Deseja pagar usando o SALDO da sua carteira Melhor Envio e gerar as etiquetas oficiais para as remessas selecionadas já enviadas ao carrinho?`);
    if (!ok) return;
  }

  meBatchIsRunning = true;
  setMeBatchButtonsDisabled(true);

  const progressBox = document.getElementById('me-batch-progress-box');
  const progressBar = document.getElementById('me-batch-progress-bar');
  const progressText = document.getElementById('me-batch-progress-text');
  const progressPct = document.getElementById('me-batch-progress-pct');
  const progressStats = document.getElementById('me-batch-progress-stats');
  const resultBox = document.getElementById('me-batch-result-box');

  if (progressBox) progressBox.style.display = 'block';
  if (progressBar) progressBar.style.width = '45%';
  if (progressPct) progressPct.textContent = '...';
  if (progressText) {
    progressText.textContent = mode === 'print_only'
      ? 'Gerando link oficial de impressão PDF no Melhor Envio...'
      : 'Realizando Checkout (Saldo ME), gerando etiquetas e montando PDF oficial...';
  }
  if (progressStats) progressStats.textContent = 'Aguarde, isso pode levar alguns segundos dependendo do tamanho do lote.';

  try {
    const res = await fetch('/api/shipments/melhor-envio/checkout-and-print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_ids: ids, mode })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro ao processar checkout/impressão no Melhor Envio.');

    if (progressBar) progressBar.style.width = '100%';
    if (progressPct) progressPct.textContent = '100%';
    if (progressText) progressText.textContent = 'Processamento oficial concluído!';
    if (progressStats) {
      progressStats.innerHTML = `Elegíveis: <strong>${data.eligible_count || 0}</strong> | Pagas agora: <strong>${data.paid_count || 0}</strong> | Geradas: <strong>${data.generated_count || 0}</strong> | Rastreios capturados: <strong>${data.tracking_updated || 0}</strong>`;
    }

    await loadShipments();
    refreshMeBatchSelectionCounts();

    const urls = Array.isArray(data.print_urls) ? data.print_urls : [];
    const errs = Array.isArray(data.errors) ? data.errors : [];

    if (resultBox) {
      resultBox.style.display = 'block';
      const pdfButtons = urls.map((u, idx) => `
        <a href="${escapeHtml(u)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="background:#16a34a; border-color:#15803d; text-decoration:none; font-weight:700; margin-right:0.5rem; margin-top:0.35rem;">
          Abrir PDF Oficial de Etiquetas${urls.length > 1 ? ' (Lote ' + (idx + 1) + ')' : ''} ↗
        </a>
      `).join('');

      const errHtml = errs.length > 0
        ? `<div style="margin-top:0.6rem; background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:0.6rem; color:#b91c1c; font-size:0.78rem;">${errs.map(e => `<div>• ${escapeHtml(e)}</div>`).join('')}</div>`
        : '';

      resultBox.innerHTML = `
        <div style="background:${urls.length > 0 ? '#ecfdf5' : '#fffbeb'}; border:1px solid ${urls.length > 0 ? '#86efac' : '#fcd34d'}; border-radius:8px; padding:0.85rem; font-size:0.82rem;">
          <div style="font-weight:800; color:${urls.length > 0 ? '#15803d' : '#b45309'}; margin-bottom:0.35rem;">
            ${urls.length > 0 ? '✓ Etiquetas oficiais prontas para impressão!' : '⚠ Nenhum PDF retornado (verifique o saldo ou avisos abaixo).'}
          </div>
          <div>${pdfButtons}</div>
          ${errHtml}
        </div>
      `;
    }

    if (urls.length === 1) {
      window.open(urls[0], '_blank', 'noopener');
    }
  } catch (err) {
    if (progressBar) progressBar.style.width = '0%';
    if (resultBox) {
      resultBox.style.display = 'block';
      resultBox.innerHTML = `<div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:0.75rem; color:#b91c1c; font-size:0.82rem; font-weight:600;">${escapeHtml(err.message)}</div>`;
    }
    showToast(err.message, 'error');
  } finally {
    meBatchIsRunning = false;
    setMeBatchButtonsDisabled(false);
  }
}
window.runMelhorEnvioCheckoutAndPrint = runMelhorEnvioCheckoutAndPrint;

async function syncMelhorEnvioTrackings() {
  if (currentRole !== 'admin') return showToast('Acesso restrito ao administrador.', 'warning');
  const btn = document.getElementById('btn-sync-me-tracking');
  const selectedIds = Array.from(window.selectedShipmentIds);
  const origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Sincronizando...'; }

  try {
    const res = await fetch('/api/shipments/melhor-envio/sync-tracking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_ids: selectedIds })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro ao sincronizar rastreios.');

    showToast(data.message || 'Rastreios e valores sincronizados!', 'success');
    await loadShipments();
    if (typeof loadBillingData === 'function') loadBillingData();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
  } catch (err) {
    showToast(err.message || 'Erro ao sincronizar rastreios.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = origText || 'Sincronizar Rastreios & Valores (ME)'; }
  }
}
window.syncMelhorEnvioTrackings = syncMelhorEnvioTrackings;

/* --------------------------------------------------------------------------
   MODAIS DE DETALHE E ATUALIZAÇÃO DE STATUS DA REMESSA
   -------------------------------------------------------------------------- */
function canEditShipmentRecord(s) {
  if (!s) return false;
  const shipStatus = String(s.status || '').toLowerCase();
  const meStatus = String(s.melhor_envio_status || '').toLowerCase();
  if (['a_caminho', 'dispatched', 'entregue', 'delivered', 'cancelado'].includes(shipStatus)) return false;
  if (s.melhor_envio_order_id && ['paid', 'released', 'generated', 'posted', 'delivered'].includes(meStatus)) return false;
  return true;
}

function renderShipmentDetailModalView() {
  const data = window._activeDetailShipmentData;
  if (!data || !data.shipment) return;
  const s = data.shipment;
  const items = data.items || [];

  const meStatus = String(s.melhor_envio_status || '').toLowerCase();
  const errorMessage = s.melhor_envio_error || s.nf_error || '';
  const hasError = Boolean(errorMessage) || meStatus === 'error';
  const isCorrected = meStatus === 'corrigido' && !hasError;
  const canEdit = canEditShipmentRecord(s);

  const titleEl = document.getElementById('shipment-detail-title');
  if (titleEl) titleEl.textContent = `Remessa ${s.code}`;

  const addressLine = [
    s.dest_address || '',
    s.dest_number ? `nº ${s.dest_number}` : '',
    s.dest_complement ? `(${s.dest_complement})` : ''
  ].filter(Boolean).join(', ');
  const neighborhoodLine = [
    s.dest_neighborhood || '',
    s.dest_city && s.dest_state ? `${s.dest_city} - ${s.dest_state}` : (s.dest_city || s.dest_state || '')
  ].filter(Boolean).join(' • ');

  const body = document.getElementById('shipment-detail-body');
  if (!body) return;

  body.innerHTML = `
      ${hasError ? `
        <div style="background: #fef2f2; border: 1px solid #fca5a5; border-left: 4px solid #dc2626; border-radius: 8px; padding: 0.8rem 1rem; margin-bottom: 1rem; display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap;">
          <div style="flex: 1; min-width: 220px;">
            <div style="font-size: 0.78rem; font-weight: 800; color: #991b1b; text-transform: uppercase;">Erro encontrado ao enviar esta remessa</div>
            <div style="font-size: 0.84rem; color: #7f1d1d; margin-top: 0.25rem; line-height: 1.4;">${escapeHtml(errorMessage || 'Verifique CEP, endereço ou CPF/CNPJ do destinatário.')}</div>
          </div>
          ${canEdit ? `
            <button type="button" class="btn btn-sm" onclick="renderShipmentDetailEditForm()" style="background: #dc2626; color: #ffffff; border: none; font-weight: 700; padding: 0.45rem 0.85rem; border-radius: 6px; cursor: pointer; white-space: nowrap;">
              Corrigir Dados Agora
            </button>
          ` : ''}
        </div>
      ` : ''}

      ${isCorrected ? `
        <div style="background: #ecfdf5; border: 1px solid #6ee7b7; border-left: 4px solid #10b981; border-radius: 8px; padding: 0.75rem 1rem; margin-bottom: 1rem;">
          <div style="font-size: 0.8rem; font-weight: 800; color: #065f46;">Dados Corrigidos • Pronto para nova tentativa de envio</div>
          <div style="font-size: 0.78rem; color: #047857; margin-top: 0.15rem;">
            ${s.corrected_by ? `Corrigido por <strong>${escapeHtml(s.corrected_by)}</strong>` : 'Endereço/dados revisados'}${s.corrected_at ? ` em ${formatServerDateTime(s.corrected_at, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}. A equipe já pode reenviar ao Melhor Envio.
          </div>
        </div>
      ` : ''}

      <!-- Identificação do Cliente / Empresa (Sem ícone) -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem 1rem; display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem; flex-wrap: wrap; gap: 0.5rem;">
        <div>
          <span style="font-size: 0.72rem; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px;">Cliente / Solicitante da Remessa</span>
          <div style="font-size: 1.05rem; font-weight: 800; color: #0f172a; margin-top: 2px;">
            ${escapeHtml(s.client_name || 'Personaliza Brindes')}
          </div>
        </div>
        ${s.client_email ? `
          <div style="font-size: 0.82rem; color: #475569; background: #ffffff; padding: 0.25rem 0.65rem; border-radius: 6px; border: 1px solid #cbd5e1;">
            ${escapeHtml(s.client_email)}
          </div>
        ` : ''}
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.25rem; background: var(--bg-card-subtle); padding: 1rem; border-radius: 10px; border: 1px solid var(--border-color);">
        <div>
          <div style="font-size: 0.78rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Destinatário & Endereço</div>
          <div style="font-weight: 700; font-size: 1rem; color: var(--text-primary); margin-top: 0.15rem;">${escapeHtml(s.recipient_name || 'Não informado')}</div>
          ${s.recipient_document ? `<div style="font-size: 0.8rem; color: #475569; margin-top: 0.15rem;">CPF/CNPJ: <strong>${escapeHtml(s.recipient_document)}</strong></div>` : ''}
          ${(s.recipient_phone || s.recipient_email) ? `<div style="font-size: 0.78rem; color: #64748b; margin-top: 0.1rem;">${[s.recipient_phone ? escapeHtml(s.recipient_phone) : '', s.recipient_email ? escapeHtml(s.recipient_email) : ''].filter(Boolean).join(' • ')}</div>` : ''}
          <div style="font-size: 0.85rem; color: var(--text-secondary); margin-top: 0.35rem;">${escapeHtml(addressLine || 'Endereço não informado')}</div>
          <div style="font-size: 0.84rem; color: var(--text-muted);">${escapeHtml(neighborhoodLine)}</div>
          <div style="font-size: 0.84rem; color: #0f172a; font-weight: 700; margin-top: 0.15rem;">CEP: ${escapeHtml(s.dest_cep || 'Não informado')}</div>
          ${s.notes ? `<div style="font-size: 0.78rem; color: #475569; margin-top: 0.35rem;"><strong>Obs:</strong> ${escapeHtml(s.notes)}</div>` : ''}
        </div>
        <div>
          <div style="font-size: 0.78rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">${canCurrentUserSeeFinance() ? 'Transporte & Valores' : 'Transporte'}</div>
          <div style="font-weight: 700; color: var(--primary); font-size: 1rem; margin-top: 0.15rem;">${escapeHtml(s.selected_carrier || '-')} (${escapeHtml(s.selected_service || '-')})</div>
          ${canCurrentUserSeeFinance() ? `<div style="font-size: 0.85rem; color: var(--text-secondary);">Valor do Frete: <strong>R$ ${(s.final_freight_price || 0).toFixed(2)}</strong></div>` : ''}
          <div style="font-size: 0.85rem; color: var(--text-muted);">Prazo: ${s.delivery_days || 0} dias úteis</div>
          ${s.tracking_code ? `<div style="margin-top: 0.4rem; font-weight: 700; font-size: 0.88rem; color: var(--success-text);">Rastreio: ${escapeHtml(s.tracking_code)}</div>` : ''}
        </div>
      </div>

      <h4 style="font-weight: 700; font-size: 0.95rem; margin-bottom: 0.5rem; color: var(--text-primary);">Produtos Inclusos na Remessa:</h4>
      <div style="margin-bottom: 1.25rem;">
        ${items.map(item => `
          <div style="display: flex; align-items: center; justify-content: space-between; padding: 0.6rem 0; border-bottom: 1px dashed var(--border-color);">
            <div style="display: flex; align-items: center; gap: 0.75rem;">
              <img src="${item.image_url || 'https://placehold.co/50'}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color);">
              <div>
                <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(item.product_name)}</div>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Código: ${escapeHtml(item.product_code)}</div>
              </div>
            </div>
            <div style="font-weight: 700; font-size: 0.9rem;">${item.quantity} un.</div>
          </div>
        `).join('')}
      </div>

      <h4 style="font-weight: 700; font-size: 0.95rem; margin-bottom: 0.5rem; color: var(--text-primary);">Embalagens & Cubagem:</h4>
      <div style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 1.15rem;">
        Total de Volumes: <strong>${s.total_volumes} volume(s)</strong> | Peso Total: <strong>${(s.total_weight || 0).toFixed(3)} kg</strong>
      </div>

      <!-- Seção de Nota Fiscal (sempre visível se emitida) e Boleto (somente com acesso financeiro) -->
      ${(canCurrentUserSeeFinance() || s.nf_url || s.nf_number) ? `
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 0.9rem 1rem;">
        <div style="font-size: 0.78rem; font-weight: 800; text-transform: uppercase; color: #334155; margin-bottom: 0.45rem;">
          ${canCurrentUserSeeFinance() ? 'Documentos Fiscais & Faturamento (NF / Boleto)' : 'Nota Fiscal da Remessa (NF-e)'}
        </div>
        ${(s.nf_url || (canCurrentUserSeeFinance() && s.boleto_url))
          ? `<div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
               ${s.nf_number ? `<span style="font-size: 0.82rem; font-weight: 700; color: #0f172a;">Nº NF: ${escapeHtml(s.nf_number)}</span>` : ''}
               ${s.nf_url ? `<a href="${escapeHtml(s.nf_url)}" target="_blank" rel="noopener" class="btn btn-sm" style="background: #16a34a; color: #ffffff; text-decoration: none; font-size: 0.78rem; font-weight: 700; padding: 0.4rem 0.85rem; border-radius: 6px;">Visualizar / Baixar NF (PDF)</a>` : ''}
               ${(canCurrentUserSeeFinance() && s.boleto_url) ? `<a href="${escapeHtml(s.boleto_url)}" download target="_blank" class="btn btn-sm" style="background: #2563eb; color: #ffffff; text-decoration: none; font-size: 0.78rem; font-weight: 700; padding: 0.4rem 0.85rem; border-radius: 6px;">Baixar Boleto</a>` : ''}
             </div>
             ${s.nf_key ? `<div style="margin-top: 0.5rem; font-size: 0.74rem; color: #475569;"><strong>Chave NF-e:</strong> <code style="background:#fff; border:1px solid #cbd5e1; padding:0.12rem 0.35rem; border-radius:4px; user-select:all;">${escapeHtml(s.nf_key)}</code></div>` : ''}`
          : `<div style="font-size: 0.82rem; color: #64748b;">${canCurrentUserSeeFinance() ? 'Nenhuma Nota Fiscal ou Boleto anexado para esta remessa até o momento.' : 'Nota Fiscal ainda não emitida para esta remessa.'}</div>`
        }
      </div>
      ` : ''}
    `;

  const actionsContainer = document.getElementById('shipment-detail-actions');
  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
        ${canEdit ? `
          <button type="button" class="btn btn-primary" onclick="renderShipmentDetailEditForm()" style="font-size: 0.82rem; padding: 0.45rem 0.95rem; font-weight: 700; ${hasError ? 'background: #dc2626; border-color: #b91c1c;' : ''}">
            ${hasError ? 'Editar / Corrigir Endereço' : 'Editar Dados / Endereço'}
          </button>
        ` : ''}
        <button type="button" class="btn btn-secondary admin-only ${currentRole === 'admin' ? '' : 'hidden'}" onclick="printPickingSlip(${s.id})" style="font-size: 0.82rem; padding: 0.45rem 0.85rem; background: #ffffff; border: 1px solid #cbd5e1; color: #334155;">
          Ordem de Separação
        </button>
        <button type="button" class="btn btn-secondary admin-only ${currentRole === 'admin' ? '' : 'hidden'}" onclick="printShippingLabel(${s.id})" style="font-size: 0.82rem; padding: 0.45rem 0.85rem; background: #ffffff; border: 1px solid #cbd5e1; color: #334155;">
          Etiqueta de Envio
        </button>
      </div>
      <button type="button" class="btn btn-secondary" onclick="closeModal('modal-shipment-detail')" style="background: #ffffff; border: 1px solid #cbd5e1; color: #334155;">Fechar</button>
    `;
  }
}
window.renderShipmentDetailModalView = renderShipmentDetailModalView;

function renderShipmentDetailEditForm() {
  const data = window._activeDetailShipmentData;
  if (!data || !data.shipment) return;
  const s = data.shipment;

  if (!canEditShipmentRecord(s)) {
    return showToast('Esta remessa já foi despachada, cancelada ou possui etiqueta emitida e não pode mais ser editada.', 'warning');
  }

  const meStatus = String(s.melhor_envio_status || '').toLowerCase();
  const errorMessage = s.melhor_envio_error || s.nf_error || '';
  const hasError = Boolean(errorMessage) || meStatus === 'error';

  const titleEl = document.getElementById('shipment-detail-title');
  if (titleEl) titleEl.textContent = `Editar Remessa ${s.code}`;

  const body = document.getElementById('shipment-detail-body');
  if (!body) return;

  body.innerHTML = `
    ${hasError ? `
      <div style="background: #fef2f2; border: 1px solid #fca5a5; border-left: 4px solid #dc2626; border-radius: 8px; padding: 0.75rem 0.95rem; margin-bottom: 1rem;">
        <div style="font-size: 0.76rem; font-weight: 800; color: #991b1b; text-transform: uppercase;">Erro reportado na remessa</div>
        <div style="font-size: 0.82rem; color: #7f1d1d; margin-top: 0.2rem; line-height: 1.4;">${escapeHtml(errorMessage || 'Corrija o CEP, endereço ou CPF/CNPJ abaixo.')}</div>
      </div>
    ` : ''}

    <form id="form-edit-shipment-details" onsubmit="submitEditShipmentDetails(event)">
      <input type="hidden" id="edit-ship-id" value="${s.id}">

      <div style="font-size: 0.76rem; font-weight: 800; color: var(--primary); text-transform: uppercase; margin-bottom: 0.55rem;">1. Dados do Destinatário</div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 1rem;">
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-recipient-name">Nome Completo <span style="color:#ef4444;">*</span></label>
          <input type="text" id="edit-ship-recipient-name" value="${escapeHtml(s.recipient_name || '')}" required>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-recipient-doc">CPF / CNPJ</label>
          <input type="text" id="edit-ship-recipient-doc" value="${escapeHtml(s.recipient_document || '')}" placeholder="Somente números ou formatado">
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-recipient-phone">Telefone / WhatsApp</label>
          <input type="text" id="edit-ship-recipient-phone" value="${escapeHtml(s.recipient_phone || '')}" placeholder="(00) 00000-0000">
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-recipient-email">E-mail</label>
          <input type="email" id="edit-ship-recipient-email" value="${escapeHtml(s.recipient_email || '')}" placeholder="email@destinatario.com">
        </div>
      </div>

      <div style="font-size: 0.76rem; font-weight: 800; color: var(--primary); text-transform: uppercase; margin-bottom: 0.55rem; padding-top: 0.75rem; border-top: 1px solid #e2e8f0;">2. Endereço de Entrega</div>
      <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.75rem; margin-bottom: 0.85rem;">
        <div class="form-group" style="margin-bottom: 0; grid-column: span 2;">
          <label for="edit-ship-cep">CEP <span style="color:#ef4444;">*</span></label>
          <div style="display: flex; gap: 0.4rem;">
            <input type="text" id="edit-ship-cep" value="${escapeHtml(s.dest_cep || '')}" placeholder="00000-000" maxlength="9" onblur="lookupEditShipmentCep()" required style="flex: 1;">
            <button type="button" id="btn-edit-ship-cep" class="btn btn-secondary btn-sm" onclick="lookupEditShipmentCep(true)" style="white-space: nowrap; font-size: 0.76rem; font-weight: 700;">Buscar CEP</button>
          </div>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-city">Cidade <span style="color:#ef4444;">*</span></label>
          <input type="text" id="edit-ship-city" value="${escapeHtml(s.dest_city || '')}" required>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-state">UF <span style="color:#ef4444;">*</span></label>
          <input type="text" id="edit-ship-state" value="${escapeHtml(s.dest_state || '')}" maxlength="2" style="text-transform: uppercase;" required>
        </div>

        <div class="form-group" style="margin-bottom: 0; grid-column: span 3;">
          <label for="edit-ship-address">Endereço (Rua / Avenida) <span style="color:#ef4444;">*</span></label>
          <input type="text" id="edit-ship-address" value="${escapeHtml(s.dest_address || '')}" required>
        </div>
        <div class="form-group" style="margin-bottom: 0;">
          <label for="edit-ship-number">Número</label>
          <input type="text" id="edit-ship-number" value="${escapeHtml(s.dest_number || 'S/N')}" placeholder="S/N">
        </div>

        <div class="form-group" style="margin-bottom: 0; grid-column: span 2;">
          <label for="edit-ship-neighborhood">Bairro</label>
          <input type="text" id="edit-ship-neighborhood" value="${escapeHtml(s.dest_neighborhood || '')}">
        </div>
        <div class="form-group" style="margin-bottom: 0; grid-column: span 2;">
          <label for="edit-ship-complement">Complemento</label>
          <input type="text" id="edit-ship-complement" value="${escapeHtml(s.dest_complement || '')}" placeholder="Apto, Bloco, Referência">
        </div>
      </div>

      <div class="form-group" style="margin-bottom: 0;">
        <label for="edit-ship-notes">Observações (opcional)</label>
        <input type="text" id="edit-ship-notes" value="${escapeHtml(s.notes || '')}" placeholder="Observações internas ou referência">
      </div>
    </form>
  `;

  const actionsContainer = document.getElementById('shipment-detail-actions');
  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <button type="button" class="btn btn-secondary" onclick="renderShipmentDetailModalView()" style="background: #ffffff; border: 1px solid #cbd5e1; color: #334155;">
        Voltar aos Detalhes
      </button>
      <button type="button" id="btn-save-edit-shipment" class="btn btn-primary" onclick="document.getElementById('form-edit-shipment-details')?.requestSubmit()" style="font-weight: 700; ${hasError ? 'background: #16a34a; border-color: #15803d;' : ''}">
        ${hasError ? 'Salvar e Marcar como Corrigido' : 'Salvar Alterações'}
      </button>
    `;
  }
}
window.renderShipmentDetailEditForm = renderShipmentDetailEditForm;

async function lookupEditShipmentCep(showFeedback = false) {
  const cepInput = document.getElementById('edit-ship-cep');
  if (!cepInput) return;
  const digits = String(cepInput.value || '').replace(/\D/g, '');
  if (digits.length !== 8) {
    if (showFeedback) showToast('Digite um CEP válido com 8 números.', 'warning');
    return;
  }

  const btn = document.getElementById('btn-edit-ship-cep');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Buscando...';
  }

  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    const data = await res.json();
    if (data && !data.erro) {
      if (data.logradouro) document.getElementById('edit-ship-address').value = data.logradouro;
      if (data.bairro) document.getElementById('edit-ship-neighborhood').value = data.bairro;
      if (data.localidade) document.getElementById('edit-ship-city').value = data.localidade;
      if (data.uf) document.getElementById('edit-ship-state').value = data.uf;
      if (showFeedback) showToast('Endereço preenchido pelo CEP!', 'success');
    } else if (showFeedback) {
      showToast('CEP não encontrado na base dos Correios (ViaCEP). Verifique os dígitos.', 'error');
    }
  } catch (err) {
    if (showFeedback) showToast('Não foi possível consultar o CEP no momento.', 'warning');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Buscar CEP';
    }
  }
}
window.lookupEditShipmentCep = lookupEditShipmentCep;

async function submitEditShipmentDetails(event) {
  event.preventDefault();
  const shipmentId = document.getElementById('edit-ship-id')?.value;
  if (!shipmentId) return;

  const payload = {
    recipient_name: document.getElementById('edit-ship-recipient-name')?.value?.trim() || '',
    recipient_document: document.getElementById('edit-ship-recipient-doc')?.value?.trim() || '',
    recipient_phone: document.getElementById('edit-ship-recipient-phone')?.value?.trim() || '',
    recipient_email: document.getElementById('edit-ship-recipient-email')?.value?.trim() || '',
    dest_cep: document.getElementById('edit-ship-cep')?.value?.trim() || '',
    dest_address: document.getElementById('edit-ship-address')?.value?.trim() || '',
    dest_number: document.getElementById('edit-ship-number')?.value?.trim() || 'S/N',
    dest_neighborhood: document.getElementById('edit-ship-neighborhood')?.value?.trim() || '',
    dest_complement: document.getElementById('edit-ship-complement')?.value?.trim() || '',
    dest_city: document.getElementById('edit-ship-city')?.value?.trim() || '',
    dest_state: (document.getElementById('edit-ship-state')?.value?.trim() || '').toUpperCase(),
    notes: document.getElementById('edit-ship-notes')?.value?.trim() || ''
  };

  const btn = document.getElementById('btn-save-edit-shipment');
  const prevText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Salvando...';
  }

  try {
    const res = await fetch(`/api/shipments/${shipmentId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar alterações da remessa.');

    if (window._activeDetailShipmentData && data.shipment) {
      window._activeDetailShipmentData.shipment = data.shipment;
    }

    showToast(data.message || 'Dados da remessa atualizados com sucesso!', 'success');
    renderShipmentDetailModalView();

    if (typeof loadShipments === 'function') {
      loadShipments();
    }
  } catch (err) {
    showToast(err.message, 'error');
    alert(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  }
}
window.submitEditShipmentDetails = submitEditShipmentDetails;

async function openShipmentDetailModal(shipmentId, startInEditMode = false) {
  try {
    const res = await fetch(`/api/shipments/${shipmentId}`);
    if (!res.ok) return showToast('Erro ao carregar detalhes da remessa.', 'error');

    const data = await res.json();
    window._activeDetailShipmentData = data;

    if (startInEditMode && canEditShipmentRecord(data.shipment)) {
      renderShipmentDetailEditForm();
    } else {
      renderShipmentDetailModalView();
    }

    document.getElementById('modal-shipment-detail').classList.remove('hidden');
  } catch (err) {
    showToast('Erro ao abrir detalhes.', 'error');
  }
}

// --------------------------------------------------------------------------
//  GERAÇÃO E IMPRESSÃO DE ORDEM DE SEPARAÇÃO E ETIQUETA DE ENVIO
// --------------------------------------------------------------------------

function generateSVGBarcode(text) {
  const clean = String(text || '123456789').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  let bars = '11010110010110';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const pattern = (code * 15485863) % 2047;
    bars += pattern.toString(2).padStart(11, '0');
  }
  bars += '1100011101011';

  let svgBars = '';
  let x = 10;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] === '1') {
      svgBars += `<rect x="${x}" y="5" width="2" height="45" fill="#000000" />`;
    }
    x += 2;
  }

  return `
    <svg width="${x + 10}" height="65" viewBox="0 0 ${x + 10} 65" xmlns="http://www.w3.org/2000/svg" style="max-width: 100%; display: block; margin: 0 auto;">
      ${svgBars}
      <text x="${(x + 10) / 2}" y="60" font-family="monospace" font-size="11" font-weight="bold" text-anchor="middle" fill="#000000">${clean}</text>
    </svg>
  `;
}

async function printPickingSlip(shipmentId) {
  if (currentRole !== 'admin') {
    return showToast('Acesso permitido apenas para o perfil de Administrador.', 'warning');
  }
  try {
    const res = await fetch(`/api/shipments/${shipmentId}`);
    if (!res.ok) return showToast('Erro ao obter dados da remessa.', 'error');
    const data = await res.json();
    const s = data.shipment;
    const items = data.items || [];

    const printWin = window.open('', '_blank', 'width=800,height=900');
    if (!printWin) return showToast('Permita pop-ups no navegador para visualizar a Ordem de Separação.', 'warning');

    const formattedDate = s.created_at 
      ? formatServerDateTime(s.created_at, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }, '') 
      : formatServerDate(new Date(), {}, '');

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>Ordem de Separação - ${s.code}</title>
        <style>
          @page { size: A4; margin: 12mm; }
          body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; line-height: 1.4; background: #fff; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; }
          .logo { font-size: 1.5rem; font-weight: 900; color: #0f172a; letter-spacing: -0.5px; }
          .subtitle { font-size: 0.85rem; color: #475569; margin-top: 2px; }
          .doc-title { text-align: right; }
          .doc-title h2 { margin: 0; font-size: 1.25rem; color: #0f172a; font-weight: 800; }
          .doc-title p { margin: 2px 0 0 0; font-size: 0.85rem; color: #475569; }
          .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 15px; margin-bottom: 20px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 15px; }
          .info-box h4 { margin: 0 0 6px 0; font-size: 0.75rem; text-transform: uppercase; color: #475569; font-weight: 700; letter-spacing: 0.5px; }
          .info-box p { margin: 0; font-size: 0.9rem; font-weight: 600; color: #0f172a; }
          .table { width: 100%; border-collapse: collapse; margin-bottom: 25px; }
          .table th { background: #0f172a; color: #ffffff; text-align: left; padding: 10px 12px; font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.5px; }
          .table td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 0.9rem; }
          .table tr:nth-child(even) { background: #f8fafc; }
          .checkbox-cell { text-align: center; width: 60px; }
          .checkbox-box { display: inline-block; width: 20px; height: 20px; border: 2px solid #64748b; border-radius: 4px; }
          .summary-box { background: #f1f5f9; border-radius: 8px; padding: 12px 15px; margin-bottom: 30px; font-size: 0.9rem; display: flex; justify-content: space-between; border: 1px solid #cbd5e1; }
          .footer-sign { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 50px; }
          .sign-line { border-top: 1px solid #64748b; text-align: center; padding-top: 6px; font-size: 0.85rem; color: #334155; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="logo">PERSONALIZA BRINDES</div>
            <div class="subtitle">Sistema de Gestão Logística & Expedição</div>
          </div>
          <div class="doc-title">
            <h2>ORDEM DE SEPARAÇÃO</h2>
            <p>Remessa: <strong>${s.code}</strong></p>
            <p>Data: ${formattedDate}</p>
          </div>
        </div>

        <div class="info-grid">
          <div class="info-box">
            <h4>CLIENTE / SOLICITANTE</h4>
            <p style="font-size: 1.05rem; color: #4338ca; font-weight: 800;">${s.client_name || 'Personaliza Brindes'}</p>
            ${s.client_email ? `<p style="font-size: 0.82rem; color: #64748b; margin-top: 3px;">${s.client_email}</p>` : ''}
          </div>
          <div class="info-box">
            <h4>DESTINATÁRIO & ENDEREÇO</h4>
            <p style="font-size: 1rem; color: #0284c7; font-weight: 800;">${s.recipient_name || 'Cliente'}</p>
            <p>${s.dest_address || ''}</p>
            <p>${s.dest_city || ''} / ${s.dest_state || ''} — CEP: ${s.dest_cep || ''}</p>
          </div>
          <div class="info-box">
            <h4>TRANSPORTE & EXPEDIÇÃO</h4>
            <p style="font-size: 1rem;">${s.selected_carrier || 'Transportadora'} (${s.selected_service || 'Padrão'})</p>
            <p style="margin-top: 4px;">Volumes: <strong>${s.total_volumes || 1} volume(s)</strong> | Peso: <strong>${(s.total_weight || 0).toFixed(3)} kg</strong></p>
            ${s.tracking_code ? `<p style="color: #16a34a; margin-top: 4px;">Rastreio: ${s.tracking_code}</p>` : ''}
          </div>
        </div>

        <h3 style="font-size: 1rem; margin-bottom: 10px; color: #0f172a; font-weight: 800;">ITENS A SEREM SEPARADOS NO ESTOQUE</h3>
        <table class="table">
          <thead>
            <tr>
              <th style="width: 50px;">Item</th>
              <th style="width: 130px;">Código</th>
              <th>Descrição do Produto</th>
              <th style="text-align: center; width: 110px;">Qtd. Separar</th>
              <th class="checkbox-cell">Conferido</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((item, idx) => `
              <tr>
                <td><strong>#${idx + 1}</strong></td>
                <td><code style="background: #e2e8f0; padding: 3px 6px; border-radius: 4px; font-weight: 700;">${item.product_code}</code></td>
                <td><strong>${item.product_name}</strong></td>
                <td style="text-align: center; font-size: 1.1rem; font-weight: 800; color: #0284c7;">${item.quantity} un.</td>
                <td class="checkbox-cell"><span class="checkbox-box"></span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="summary-box">
          <div>Tipos de Produtos: <strong>${items.length} item(ns)</strong></div>
          <div>Total de Unidades a Separar: <strong>${items.reduce((acc, curr) => acc + curr.quantity, 0)} unidades</strong></div>
        </div>

        <div class="footer-sign">
          <div class="sign-line">
            Separado por (Nome / Rubrica)
          </div>
          <div class="sign-line">
            Conferido por (Nome / Rubrica)
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          }
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  } catch (err) {
    showToast('Erro ao gerar Ordem de Separação.', 'error');
  }
}

async function printShippingLabel(shipmentId) {
  if (currentRole !== 'admin') {
    return showToast('Acesso permitido apenas para o perfil de Administrador.', 'warning');
  }
  try {
    const res = await fetch(`/api/shipments/${shipmentId}`);
    if (!res.ok) return showToast('Erro ao obter dados da remessa.', 'error');
    const data = await res.json();
    const s = data.shipment;

    const printWin = window.open('', '_blank', 'width=500,height=700');
    if (!printWin) return showToast('Permita pop-ups no navegador para visualizar a Etiqueta de Envio.', 'warning');

    const barcodeSVG = generateSVGBarcode(s.tracking_code || s.code);

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>Etiqueta de Envio - ${s.code}</title>
        <style>
          @page { size: 100mm 150mm; margin: 0; }
          body { font-family: Arial, sans-serif; color: #000000; margin: 0; padding: 8px; width: 96mm; height: 146mm; box-sizing: border-box; background: #fff; }
          .label-container { border: 3px solid #000000; border-radius: 4px; padding: 10px; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; }
          .header { border-bottom: 3px solid #000000; padding-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
          .carrier-name { font-size: 1.4rem; font-weight: 900; text-transform: uppercase; letter-spacing: -0.5px; }
          .service-name { font-size: 0.9rem; font-weight: 800; background: #000; color: #fff; padding: 3px 8px; border-radius: 3px; text-transform: uppercase; }
          .recipient-block { border-bottom: 3px solid #000000; padding: 10px 0; }
          .recipient-title { font-size: 0.72rem; font-weight: 900; text-transform: uppercase; color: #222; }
          .recipient-name { font-size: 1.15rem; font-weight: 900; margin: 4px 0; line-height: 1.2; }
          .recipient-address { font-size: 0.9rem; line-height: 1.35; margin-top: 4px; }
          .cep-badge { font-size: 1.25rem; font-weight: 900; background: #000; color: #fff; display: inline-block; padding: 4px 10px; margin-top: 8px; border-radius: 4px; letter-spacing: 1px; }
          .barcode-block { text-align: center; border-bottom: 3px solid #000000; padding: 10px 0; }
          .sender-block { padding-top: 8px; font-size: 0.75rem; line-height: 1.35; }
          .sender-title { font-weight: 900; text-transform: uppercase; color: #333; margin-bottom: 2px; }
          .footer-info { display: flex; justify-content: space-between; font-size: 0.78rem; font-weight: 900; border-top: 2px solid #000; padding-top: 6px; margin-top: 6px; }
        </style>
      </head>
      <body>
        <div class="label-container">
          <div class="header">
            <div class="carrier-name">${s.selected_carrier || 'TRANSPORTADORA'}</div>
            <div class="service-name">${s.selected_service || 'PADRÃO'}</div>
          </div>

          <div class="recipient-block">
            <div class="recipient-title">DESTINATÁRIO</div>
            <div class="recipient-name">${s.recipient_name || 'CLIENTE'}</div>
            <div class="recipient-address">
              ${s.dest_address || ''}<br>
              ${s.dest_city || ''} / ${s.dest_state || ''}
            </div>
            <div class="cep-badge">CEP: ${s.dest_cep || ''}</div>
          </div>

          <div class="barcode-block">
            <div style="font-size: 0.75rem; font-weight: 900; margin-bottom: 4px; text-transform: uppercase;">CÓDIGO DE RASTREIO / EXPEDIÇÃO</div>
            ${barcodeSVG}
          </div>

          <div>
            <div class="sender-block">
              <div class="sender-title">REMETENTE / CLIENTE</div>
              <strong>${s.client_name ? escapeHtml(s.client_name) + ' (Personaliza Flow)' : 'Personaliza Brindes Logística'}</strong><br>
              Rua Açucena, 100 — Bairro Jardim Eldorado<br>
              Palhoça / SC — CEP: 88133-700
            </div>

            <div class="footer-info">
              <span>REMESSA: ${s.code}</span>
              <span>VOL: 1/${s.total_volumes || 1}</span>
              <span>PESO: ${(s.total_weight || 0).toFixed(2)} KG</span>
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          }
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  } catch (err) {
    showToast('Erro ao gerar Etiqueta de Envio.', 'error');
  }
}

function openUpdateStatusModal(shipmentId, currentStatus, currentTracking) {
  document.getElementById('status-shipment-id').value = shipmentId;
  
  let select = document.getElementById('select-shipment-status');
  if (select) {
    let normalized = (currentStatus || 'em_aberto').toLowerCase();
    if (normalized === 'em_aberto') select.value = 'em_aberto';
    else if (['separacao', 'em_preparacao', 'draft', 'quoted'].includes(normalized)) select.value = 'separacao';
    else if (['a_caminho', 'dispatched'].includes(normalized)) select.value = 'a_caminho';
    else if (['entregue', 'delivered'].includes(normalized)) select.value = 'entregue';
    else if (normalized === 'devolvido') select.value = 'devolvido';
    else if (normalized === 'cancelado') select.value = 'cancelado';
  }

  const trackingInput = document.getElementById('input-shipment-tracking');
  if (trackingInput) trackingInput.value = currentTracking || '';

  document.getElementById('modal-update-status').classList.remove('hidden');
}

function openCancelShipmentModal(shipmentId) {
  if (currentRole !== 'admin') return showToast('Acesso restrito ao administrador.', 'warning');
  const entry = (window.allDetailedShipments || []).find(d => Number(d.shipment && d.shipment.id) === Number(shipmentId));
  const s = entry ? entry.shipment : null;
  const items = entry && Array.isArray(entry.items) ? entry.items : [];
  const totalUnits = items.reduce((acc, it) => acc + (parseInt(it.quantity, 10) || 0), 0);

  document.getElementById('cancel-shipment-id').value = shipmentId;
  const reasonEl = document.getElementById('cancel-shipment-reason');
  if (reasonEl) reasonEl.value = '';

  const infoEl = document.getElementById('cancel-shipment-info');
  if (infoEl && s) {
    infoEl.innerHTML = `
      <div><strong>Remessa:</strong> ${escapeHtml(s.code)}${s.external_order_id ? ' • Pedido #' + escapeHtml(s.external_order_id) : ''}</div>
      <div><strong>Destinatário:</strong> ${escapeHtml(s.recipient_name || 'Não informado')} (${escapeHtml(s.dest_city || '')}${s.dest_state ? '/' + escapeHtml(s.dest_state) : ''})</div>
      <div><strong>Itens a devolver ao estoque:</strong> ${totalUnits} unidade(s)</div>
    `;
  }

  const meWrap = document.getElementById('cancel-shipment-me-wrap');
  const meChk = document.getElementById('chk-cancel-in-me');
  const meStatus = String((s && s.melhor_envio_status) || '').toLowerCase();
  const canCancelInMe = Boolean(s && s.melhor_envio_order_id && !['posted', 'delivered', 'canceled'].includes(meStatus));
  if (meWrap) meWrap.style.display = canCancelInMe ? 'block' : 'none';
  if (meChk) meChk.checked = canCancelInMe;

  openModal('modal-cancel-shipment');
}

async function confirmCancelShipment() {
  const shipmentId = document.getElementById('cancel-shipment-id')?.value;
  const reason = (document.getElementById('cancel-shipment-reason')?.value || '').trim();
  const cancelInMe = Boolean(document.getElementById('chk-cancel-in-me')?.checked);
  const btn = document.getElementById('btn-confirm-cancel-shipment');
  if (!shipmentId) return;

  if (btn) { btn.disabled = true; btn.textContent = 'Cancelando...'; }
  try {
    const res = await fetch(`/api/shipments/${shipmentId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason,
        cancel_in_melhor_envio: cancelInMe
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erro ao cancelar remessa.');

    showToast(data.message || 'Remessa cancelada com sucesso!', 'success');
    if (data.melhor_envio_warning) {
      showToast('Aviso Melhor Envio: ' + data.melhor_envio_warning, 'warning');
    }

    closeModal('modal-cancel-shipment');
    await loadShipments();
    if (typeof loadProducts === 'function') loadProducts();
    if (typeof loadBillingData === 'function') loadBillingData();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
  } catch (err) {
    showToast(err.message || 'Erro ao cancelar remessa.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Confirmar Cancelamento'; }
  }
}
window.openCancelShipmentModal = openCancelShipmentModal;
window.confirmCancelShipment = confirmCancelShipment;

async function saveShipmentStatus(e) {
  if (e) e.preventDefault();

  const shipmentId = document.getElementById('status-shipment-id').value;
  const status = document.getElementById('select-shipment-status').value;
  const tracking_code = document.getElementById('input-shipment-tracking').value.trim();

  try {
    const res = await fetch(`/api/shipments/${shipmentId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, tracking_code })
    });

    const data = await res.json();
    if (!res.ok) return showToast('Erro ao atualizar status: ' + data.error, 'error');

    closeModal('modal-update-status');
    showToast(
      data.webhook_dispatched
        ? 'Status e rastreio atualizados e enviados automaticamente via Webhook ao site do cliente!'
        : 'Status da remessa atualizado com sucesso!',
      'success'
    );
    await loadShipments();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
  } catch (err) {
    showToast('Erro de conexão ao salvar status.', 'error');
  }
}

/* ==========================================================================
   7. CONFIGURAÇÕES & MELHOR ENVIO (EXCLUSIVO)
   ========================================================================== */
async function loadSettings() {
  try {
    const res = await fetch('/api/settings');
    const settings = await res.json();

    const originInput = document.getElementById('input-origin-cep');
    const markupInput = document.getElementById('input-markup-percent');
    const fixedFeeInput = document.getElementById('input-fixed-fee');
    const declaredValInput = document.getElementById('input-declared-unit-value');
    const envInput = document.getElementById('input-melhor-envio-env');
    const tokenInput = document.getElementById('input-melhor-envio-token');
    const statusBadge = document.getElementById('badge-melhor-envio-status');

    if (originInput) originInput.value = settings.origin_cep || '88133700';
    if (markupInput) markupInput.value = settings.default_markup_percent ?? 10;
    if (fixedFeeInput) fixedFeeInput.value = settings.default_fixed_fee ?? 0;
    if (declaredValInput) declaredValInput.value = settings.default_declared_unit_value ?? 10;
    if (envInput) envInput.value = settings.melhor_envio_env || 'production';
    if (tokenInput) {
      tokenInput.value = '';
      tokenInput.placeholder = settings.has_melhor_envio_token
        ? `Token ativo protegido (${settings.melhor_envio_token_masked || 'Configurado'}). Cole um novo token aqui apenas se desejar substituí-lo.`
        : 'Cole aqui o Token JWT gerado no painel do Melhor Envio...';
    }

    if (statusBadge) {
      if (settings.has_melhor_envio_token) {
        statusBadge.textContent = settings.melhor_envio_env === 'sandbox'
          ? 'Melhor Envio Conectado (Sandbox)'
          : 'Melhor Envio Conectado (Produção)';
        statusBadge.style.color = '#16a34a';
      } else {
        statusBadge.textContent = 'Token Não Configurado';
        statusBadge.style.color = '#dc2626';
      }
    }

    // Preencher Dados do Remetente (para Etiquetas Oficiais Melhor Envio)
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setVal('input-sender-name', settings.sender_name);
    setVal('input-sender-cnpj', settings.sender_company_document);
    setVal('input-sender-cpf', settings.sender_document);
    setVal('input-sender-ie', settings.sender_state_register);
    setVal('input-sender-phone', settings.sender_phone);
    setVal('input-sender-email', settings.sender_email);
    setVal('input-sender-address', settings.sender_address);
    setVal('input-sender-number', settings.sender_number);
    setVal('input-sender-complement', settings.sender_complement);
    setVal('input-sender-district', settings.sender_district);
    setVal('input-sender-city', settings.sender_city);
    setVal('input-sender-state', settings.sender_state);
    setVal('input-me-default-service', settings.melhor_envio_default_service_id || 'auto');

    const nonCommEl = document.getElementById('input-me-non-commercial');
    if (nonCommEl) nonCommEl.checked = settings.melhor_envio_non_commercial !== '0';

    const senderReadyBadge = document.getElementById('badge-sender-ready');
    if (senderReadyBadge) {
      const isReady = Boolean(
        settings.sender_name &&
        (settings.sender_company_document || settings.sender_document) &&
        settings.sender_phone &&
        settings.sender_email &&
        settings.sender_address &&
        settings.sender_number &&
        settings.sender_district &&
        settings.sender_city &&
        settings.sender_state &&
        settings.origin_cep
      );
      senderReadyBadge.textContent = isReady ? '✓ Remetente Pronto p/ Etiquetas' : '⚠ Complete os campos obrigatórios (*)';
      senderReadyBadge.style.background = isReady ? '#ecfdf5' : '#fffbeb';
      senderReadyBadge.style.color = isReady ? '#15803d' : '#b45309';
    }

    if (currentRole === 'admin' && typeof loadBlingSettings === 'function') {
      loadBlingSettings();
    }
  } catch (err) {
    console.error('Erro ao carregar configurações:', err);
  }
}

async function checkMelhorEnvioAccount() {
  const box = document.getElementById('me-account-check-result');
  if (!box) return;
  box.style.display = 'block';
  box.style.background = '#f8fafc';
  box.style.borderColor = '#e2e8f0';
  box.style.color = '#475569';
  box.innerHTML = 'Testando token e consultando saldo da carteira Melhor Envio...';

  try {
    const res = await fetch('/api/settings/melhor-envio/account');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao verificar conta.');

    if (data.connected) {
      const bal = (Number(data.balance) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      box.style.background = '#ecfdf5';
      box.style.borderColor = '#86efac';
      box.style.color = '#15803d';
      box.innerHTML = `<strong>✓ Token válido (${data.env === 'sandbox' ? 'Sandbox' : 'Produção'})!</strong> Saldo disponível na carteira Melhor Envio: <strong>${bal}</strong>.` +
        (data.sender_warning ? `<div style="margin-top:0.35rem; color:#b45309;">⚠ ${escapeHtml(data.sender_warning)}</div>` : '');
    } else {
      box.style.background = '#fef2f2';
      box.style.borderColor = '#fecaca';
      box.style.color = '#b91c1c';
      box.innerHTML = `<strong>✕ Falha na autenticação:</strong> ${escapeHtml(data.error || 'Token inválido ou expirado.')}`;
    }
  } catch (err) {
    box.style.background = '#fef2f2';
    box.style.borderColor = '#fecaca';
    box.style.color = '#b91c1c';
    box.innerHTML = `<strong>✕ Erro:</strong> ${escapeHtml(err.message)}`;
  }
}
window.checkMelhorEnvioAccount = checkMelhorEnvioAccount;

async function testMelhorEnvioQuote() {
  const cep = document.getElementById('input-me-test-cep')?.value || '';
  const weight = document.getElementById('input-me-test-weight')?.value || '0.5';
  const length = document.getElementById('input-me-test-length')?.value || '20';
  const width = document.getElementById('input-me-test-width')?.value || '15';
  const height = document.getElementById('input-me-test-height')?.value || '10';
  const resultEl = document.getElementById('me-test-result');
  if (!resultEl) return;

  const cleanCep = String(cep).replace(/\D/g, '');
  if (cleanCep.length !== 8) {
    resultEl.innerHTML = '<div style="color: #dc2626; font-weight: 700;">Informe um CEP de destino com 8 dígitos.</div>';
    return;
  }

  resultEl.innerHTML = '<div style="color: #64748b; padding: 0.75rem 0;">Consultando valores oficiais no Melhor Envio...</div>';

  try {
    const res = await fetch('/api/settings/melhor-envio/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cep: cleanCep, weight, length, width, height })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao cotar no Melhor Envio.');

    const quotes = Array.isArray(data.quotes) ? data.quotes : [];
    if (quotes.length === 0) {
      resultEl.innerHTML = '<div style="color: #d97706; font-weight: 700;">Nenhuma opção retornada pelo Melhor Envio para este CEP.</div>';
      return;
    }

    const isLive = quotes[0] && quotes[0].source === 'melhor_envio_api';

    resultEl.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
        <span style="font-size: 0.75rem; font-weight: 800; color: #334155; text-transform: uppercase;">Tabela Retornada (CEP ${escapeHtml(cleanCep)})</span>
        <span style="font-size: 0.74rem; font-weight: 800; color: ${isLive ? '#16a34a' : '#d97706'};">
          ${isLive ? 'Fonte: API Oficial Melhor Envio' : 'Fonte: Contingência Local'}
        </span>
      </div>
      <div class="table-responsive">
        <table style="font-size: 0.78rem;">
          <thead>
            <tr>
              <th>Transportadora / Serviço</th>
              <th>Prazo</th>
              <th>Custo Melhor Envio</th>
              <th>+ Sua %</th>
              <th>+ Valor Fixo</th>
              <th>Valor Final no Flow</th>
            </tr>
          </thead>
          <tbody>
            ${quotes.map(q => `
              <tr>
                <td style="font-weight: 700; color: #0f172a;">${escapeHtml(q.carrier)} — ${escapeHtml(q.service)}</td>
                <td>${q.delivery_days} dias úteis</td>
                <td style="color: #475569; font-weight: 600;">R$ ${(Number(q.raw_price) || 0).toFixed(2).replace('.', ',')}</td>
                <td style="color: #d97706; font-weight: 700;">+${q.markup_percent}% (R$ ${(Number(q.markup_value) || 0).toFixed(2).replace('.', ',')})</td>
                <td style="color: #0284c7; font-weight: 700;">+ R$ ${(Number(q.fixed_fee) || 0).toFixed(2).replace('.', ',')}</td>
                <td style="color: var(--primary); font-weight: 800;">R$ ${(Number(q.final_price) || 0).toFixed(2).replace('.', ',')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    resultEl.innerHTML = `<div style="color: #dc2626; font-weight: 700;">Erro: ${escapeHtml(err.message)}</div>`;
  }
}
window.testMelhorEnvioQuote = testMelhorEnvioQuote;

/* --------------------------------------------------------------------------
   GESTÃO DA TRANSPORTADORA DISKTENHA
   -------------------------------------------------------------------------- */
async function loadDisktenhaSummary() {
  try {
    const res = await fetch('/api/settings/disktenha/summary');
    const data = await res.json();
    const statusBadge = document.getElementById('badge-disktenha-status');
    const totalCitiesEl = document.getElementById('disktenha-total-cities');
    if (data.active) {
      if (statusBadge) {
        statusBadge.textContent = '🟢 Ativo';
        statusBadge.style.background = '#10b981';
      }
      if (totalCitiesEl) {
        totalCitiesEl.textContent = `${data.total_cities} cidades (SC e PR)`;
      }
    } else {
      if (statusBadge) {
        statusBadge.textContent = '🔴 Inativo';
        statusBadge.style.background = '#ef4444';
      }
      if (totalCitiesEl) {
        totalCitiesEl.textContent = 'Planilha não encontrada';
      }
    }
  } catch (err) {
    console.error('Erro ao carregar resumo Disktenha:', err);
  }
}
window.loadDisktenhaSummary = loadDisktenhaSummary;

async function testDisktenhaCep() {
  const input = document.getElementById('input-disktenha-test-cep');
  const resultEl = document.getElementById('disktenha-test-result');
  if (!input || !resultEl) return;

  const cep = input.value.trim();
  if (!cep) {
    resultEl.innerHTML = '<span style="color: #ef4444;">Digite um CEP para testar.</span>';
    return;
  }

  resultEl.innerHTML = '<span style="color: #64748b;">Consultando tabela...</span>';

  try {
    const res = await fetch('/api/settings/disktenha/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cep })
    });
    const data = await res.json();

    if (data.covered && data.quote) {
      const q = data.quote;
      resultEl.innerHTML = `
        <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 0.6rem 0.75rem; color: #065f46;">
          ✅ <strong>Atendido!</strong> Cidade: <strong>${q.city}</strong><br>
          Custo Base: <strong>R$ ${q.price.toFixed(2)}</strong> | Prazo: <strong>${q.delivery_days} dias úteis</strong>
        </div>
      `;
    } else {
      resultEl.innerHTML = `
        <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 0.6rem 0.75rem; color: #991b1b;">
          ❌ <strong>Não atendido:</strong> ${data.message || 'Este CEP não está na área de entrega da Disktenha.'}
        </div>
      `;
    }
  } catch (err) {
    resultEl.innerHTML = `<span style="color: #ef4444;">Erro ao testar CEP: ${err.message}</span>`;
  }
}
window.testDisktenhaCep = testDisktenhaCep;

let cachedDisktenhaCities = [];

async function openDisktenhaCitiesModal() {
  openModal('modal-disktenha-cities');
  const tbody = document.getElementById('tbody-disktenha-cities');
  if (!tbody) return;

  if (!cachedDisktenhaCities || cachedDisktenhaCities.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 1.5rem; color: #64748b;">Carregando cidades...</td></tr>';
    try {
      const res = await fetch('/api/settings/disktenha/cities');
      cachedDisktenhaCities = await res.json();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="4" style="color: #ef4444; text-align: center;">Erro: ${err.message}</td></tr>`;
      return;
    }
  }

  renderDisktenhaCitiesTable(cachedDisktenhaCities);
}
window.openDisktenhaCitiesModal = openDisktenhaCitiesModal;

function renderDisktenhaCitiesTable(cities) {
  const tbody = document.getElementById('tbody-disktenha-cities');
  const countEl = document.getElementById('disktenha-cities-count');
  if (!tbody) return;

  if (countEl) {
    countEl.textContent = `${cities.length} cidade(s) listada(s)`;
  }

  if (!cities || cities.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 1.5rem; color: #64748b;">Nenhuma cidade encontrada.</td></tr>';
    return;
  }

  tbody.innerHTML = cities.map(c => `
    <tr>
      <td style="font-weight: 700; color: #1e293b;">${escapeHtml(c.city)}</td>
      <td style="font-family: monospace; font-size: 0.85rem; color: #475569;">${formatDisktenhaCep(c.cepStart)} a ${formatDisktenhaCep(c.cepEnd)}</td>
      <td style="font-weight: 700; color: #059669;">R$ ${parseFloat(c.cost).toFixed(2)}</td>
      <td><span class="status-badge status-delivered" style="background: #e0f2fe; color: #0369a1; border-color: #bae6fd;">${c.days} dias úteis</span></td>
    </tr>
  `).join('');
}

function formatDisktenhaCep(val) {
  const s = String(val).padStart(8, '0');
  return s.slice(0, 5) + '-' + s.slice(5);
}

function filterDisktenhaCitiesList(query) {
  const term = (query || '').toLowerCase().trim();
  if (!term) {
    renderDisktenhaCitiesTable(cachedDisktenhaCities);
    return;
  }
  const filtered = cachedDisktenhaCities.filter(c => 
    c.city.toLowerCase().includes(term) ||
    String(c.cepStart).includes(term) ||
    String(c.cepEnd).includes(term)
  );
  renderDisktenhaCitiesTable(filtered);
}
window.filterDisktenhaCitiesList = filterDisktenhaCitiesList;

async function reloadDisktenhaTable() {
  try {
    const res = await fetch('/api/settings/disktenha/reload', { method: 'POST' });
    const data = await res.json();
    cachedDisktenhaCities = [];
    await loadDisktenhaSummary();
    showToast(data.message || 'Tabela Disktenha recarregada!');
  } catch (err) {
    alert('Erro ao recarregar tabela: ' + err.message);
  }
}
window.reloadDisktenhaTable = reloadDisktenhaTable;

/* ==========================================================================
   8. EVEN LISTENTERS & MODALS
   ========================================================================== */
function initFormEvents() {
  // Busca em tempo real no estoque de Meus Produtos
  document.getElementById('search-my-products')?.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    const filtered = cachedProducts.filter(p => 
      p.name.toLowerCase().includes(term) || p.code.toLowerCase().includes(term)
    );
    renderMyProductsCatalog(filtered);
  });

  // Form Adicionar ao Carrinho
  document.getElementById('form-add-to-cart')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const productId = document.getElementById('select-cart-product').value;
    const qty = document.getElementById('input-cart-qty').value;

    if (!productId) return alert('Selecione um produto!');

    try {
      await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: parseInt(productId), quantity: parseInt(qty) })
      });
      await loadCart();
    } catch (err) {
      alert('Erro ao adicionar item ao carrinho.');
    }
  });

  // Limpar Carrinho
  document.getElementById('btn-clear-cart')?.addEventListener('click', async () => {
    if (!confirm('Deseja limpar todo o carrinho?')) return;
    await fetch('/api/cart', { method: 'DELETE' });
    await loadCart();
  });

  // Form Cotar Frete
  document.getElementById('form-quote-freight')?.addEventListener('submit', calculateFreight);

  // Confirmar Remessa
  document.getElementById('btn-confirm-shipment')?.addEventListener('click', confirmAndCreateShipment);

  // Form Configurações & Melhor Envio
  document.getElementById('form-settings')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cep = document.getElementById('input-origin-cep').value;
    const markup = document.getElementById('input-markup-percent').value;
    const fixedFee = document.getElementById('input-fixed-fee')?.value ?? '0';
    const declaredVal = document.getElementById('input-declared-unit-value')?.value ?? '10';
    const meEnv = document.getElementById('input-melhor-envio-env')?.value || 'production';
    const meToken = document.getElementById('input-melhor-envio-token')?.value || '';

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin_cep: cep,
          default_markup_percent: parseFloat(String(markup).replace(',', '.')) || 0,
          default_fixed_fee: parseFloat(String(fixedFee).replace(',', '.')) || 0,
          default_declared_unit_value: parseFloat(String(declaredVal).replace(',', '.')) || 10,
          melhor_envio_env: meEnv,
          melhor_envio_token: meToken
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar configurações.');
      if (typeof showToast === 'function') showToast(data.message || 'Configurações salvas!', 'success');
      else alert('Configurações salvas!');
      await loadSettings();
    } catch (err) {
      alert('Erro ao salvar configurações: ' + err.message);
    }
  });

  // Form Dados do Remetente (Etiquetas Oficiais Melhor Envio)
  document.getElementById('form-sender-settings')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const getVal = (id) => (document.getElementById(id)?.value || '').trim();
    const payload = {
      origin_cep: getVal('input-origin-cep'),
      sender_name: getVal('input-sender-name'),
      sender_company_document: getVal('input-sender-cnpj'),
      sender_document: getVal('input-sender-cpf'),
      sender_state_register: getVal('input-sender-ie'),
      sender_phone: getVal('input-sender-phone'),
      sender_email: getVal('input-sender-email'),
      sender_address: getVal('input-sender-address'),
      sender_number: getVal('input-sender-number'),
      sender_complement: getVal('input-sender-complement'),
      sender_district: getVal('input-sender-district'),
      sender_city: getVal('input-sender-city'),
      sender_state: getVal('input-sender-state').toUpperCase(),
      melhor_envio_default_service_id: getVal('input-me-default-service') || 'auto',
      melhor_envio_non_commercial: document.getElementById('input-me-non-commercial')?.checked ? '1' : '0'
    };

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar dados do remetente.');
      if (typeof showToast === 'function') showToast('Dados do remetente salvos com sucesso!', 'success');
      await loadSettings();
    } catch (err) {
      if (typeof showToast === 'function') showToast('Erro ao salvar remetente: ' + err.message, 'error');
      else alert('Erro ao salvar remetente: ' + err.message);
    }
  });

  // Form Salvar Configurações do Bling (NF-e API v3)
  document.getElementById('form-bling-settings')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (typeof saveBlingSettings === 'function') {
      await saveBlingSettings();
    }
  });

  // Botão Ver Resumo Embalagens
  document.getElementById('btn-calc-packages')?.addEventListener('click', async () => {
    if (!currentCart || !currentCart.items || currentCart.items.length === 0) {
      alert('Carrinho vazio!');
      return;
    }
    try {
      const res = await fetch('/api/cart/packages');
      const data = await res.json();
      showPackagesSummaryModal(data);
    } catch (err) {
      alert('Erro ao calcular embalagens.');
    }
  });

  // Botão Novo Produto
  document.getElementById('btn-open-new-product')?.addEventListener('click', () => {
    openProductForm();
  });

  // Form Salvar Produto
  document.getElementById('form-product')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const id = document.getElementById('modal-product-id').value;
    
    // Obter cliente selecionado
    const selectedClientIdVal = document.getElementById('prod-client-select')?.value;
    let targetClientId = null;
    if (currentAuthUser && currentAuthUser.role === 'client') {
      targetClientId = currentAuthUser.id;
    } else if (selectedClientIdVal) {
      targetClientId = parseInt(selectedClientIdVal, 10);
    } else if (form.dataset.targetClientId) {
      targetClientId = parseInt(form.dataset.targetClientId, 10);
    }

    const rawStockInput = document.getElementById('prod-stock-qty')?.value;
    const parsedStockVal = parseInt(rawStockInput, 10);
    const stockQtyVal = !isNaN(parsedStockVal) ? parsedStockVal : 0;

    const payload = {
      client_id: targetClientId,
      code: document.getElementById('prod-code').value.trim(),
      name: document.getElementById('prod-name').value.trim(),
      order_number: document.getElementById('prod-order-number')?.value.trim() || '',
      stock_qty: stockQtyVal,
      description: document.getElementById('prod-description')?.value.trim() || '',
      image_url: document.getElementById('prod-image-url')?.value.trim() || '/images/garrafa.png',
      unit_weight: parseFloat(document.getElementById('prod-unit-weight').value) || 0,
      unit_height: parseFloat(document.getElementById('prod-unit-height').value) || 0,
      unit_width: parseFloat(document.getElementById('prod-unit-width').value) || 0,
      unit_length: parseFloat(document.getElementById('prod-unit-length').value) || 0,
      max_qty_per_box: parseInt(document.getElementById('prod-max-qty').value, 10) || 1,
      box_weight: parseFloat(document.getElementById('prod-box-weight').value) || 0.5,
      box_height: parseFloat(document.getElementById('prod-box-height').value) || 30,
      box_width: parseFloat(document.getElementById('prod-box-width').value) || 40,
      box_length: parseFloat(document.getElementById('prod-box-length').value) || 40,
      ncm: document.getElementById('prod-ncm')?.value.trim() || '',
      fiscal_unit_value: parseFloat(document.getElementById('prod-fiscal-unit-value')?.value) || 0,
      fiscal_origin: parseInt(document.getElementById('prod-fiscal-origin')?.value, 10) || 0
    };

    try {
      const url = id ? `/api/products/${id}` : '/api/products';
      const method = id ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json();
        showToast('Erro ao salvar produto: ' + (errData.error || 'Falha no servidor'), 'error');
        return;
      }

      delete form.dataset.targetClientId;

      await loadProducts();
      if (typeof loadClients === 'function') {
        await loadClients();
      }
      if (targetClientId && typeof loadClientProducts === 'function') {
        await loadClientProducts(targetClientId);
      } else if (productFormReturnClientId && typeof loadClientProducts === 'function') {
        await loadClientProducts(productFormReturnClientId);
      }

      showToast(id ? 'Produto atualizado com sucesso!' : 'Novo produto cadastrado com sucesso!');
      closeProductForm();
    } catch (err) {
      showToast('Erro ao salvar produto: ' + err.message, 'error');
    }
  });
}

let productFormReturnTab = 'tab-products';
let productFormReturnClientId = null;

async function populateProductClientSelect(selectedClientId = null) {
  const select = document.getElementById('prod-client-select');
  if (!select) return;

  select.innerHTML = '<option value="">Geral / Empresa Principal (Sem vínculo restrito)</option>';

  try {
    if (!clientsList || clientsList.length === 0) {
      const res = await fetch('/api/clients');
      if (res.ok) clientsList = await res.json();
    }

    if (Array.isArray(clientsList)) {
      clientsList.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `${c.name} ${c.cnpj ? '(' + c.cnpj + ')' : ''}`;
        if (selectedClientId && String(c.id) === String(selectedClientId)) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });
    }
  } catch (e) {
    console.error('Erro ao listar clientes no formulário de produtos:', e);
  }
}

async function openProductForm(productId = null, targetClientId = null) {
  const form = document.getElementById('form-product');
  if (!form) return;

  // Descobre a página ativa atual para poder retornar exatamente para ela
  const activePage = document.querySelector('.tab-page:not(.hidden)');
  const currentActivePageId = activePage ? activePage.id : 'tab-products';

  if (targetClientId || currentActivePageId === 'page-client-detail') {
    productFormReturnTab = 'page-client-detail';
    productFormReturnClientId = targetClientId || activeManagingClientId || null;
  } else {
    productFormReturnTab = 'tab-products';
    productFormReturnClientId = null;
  }

  // Atualiza label do botão voltar
  const backLabel = document.getElementById('product-form-back-label');
  if (backLabel) {
    backLabel.textContent = (productFormReturnTab === 'page-client-detail')
      ? 'Voltar para o Cliente'
      : 'Voltar para Lista de Produtos';
  }

  // Reseta campos
  form.reset();
  const idInput = document.getElementById('modal-product-id');
  if (idInput) idInput.value = '';

  const previewContainer = document.getElementById('prod-image-preview-container');
  const previewImg = document.getElementById('prod-image-preview-img');
  if (previewContainer) previewContainer.style.display = 'none';

  const titleEl = document.getElementById('product-form-title');
  const subtitleEl = document.getElementById('product-form-subtitle');

  if (productId) {
    // MODO EDIÇÃO
    let p = cachedProducts.find(item => item.id === productId);
    if (!p) {
      try {
        const res = await fetch('/api/products');
        const all = await res.json();
        cachedProducts = all;
        p = cachedProducts.find(item => item.id === productId);
      } catch (e) {}
    }
    if (!p) return showToast('Produto não encontrado.', 'error');

    const effectiveClientId = p.client_id || targetClientId || null;
    await populateProductClientSelect(effectiveClientId);

    if (idInput) idInput.value = p.id;
    document.getElementById('prod-code').value = p.code || '';
    document.getElementById('prod-name').value = p.name || '';
    if (document.getElementById('prod-order-number')) document.getElementById('prod-order-number').value = p.order_number || '';
    document.getElementById('prod-stock-qty').value = p.stock_qty !== undefined && p.stock_qty !== null ? p.stock_qty : 0;
    document.getElementById('prod-description').value = p.description || '';
    document.getElementById('prod-image-url').value = p.image_url || '';

    if (previewContainer && previewImg && p.image_url) {
      previewImg.src = p.image_url;
      previewContainer.style.display = 'flex';
    }

    document.getElementById('prod-unit-weight').value = p.unit_weight !== undefined ? p.unit_weight : p.unit_weight_kg || 0;
    document.getElementById('prod-unit-height').value = p.unit_height !== undefined ? p.unit_height : p.unit_height_cm || 0;
    document.getElementById('prod-unit-width').value = p.unit_width !== undefined ? p.unit_width : p.unit_width_cm || 0;
    document.getElementById('prod-unit-length').value = p.unit_length !== undefined ? p.unit_length : p.unit_length_cm || 0;

    document.getElementById('prod-max-qty').value = p.max_qty_per_box || 1;
    document.getElementById('prod-box-weight').value = p.box_weight !== undefined ? p.box_weight : p.box_empty_weight_kg || 0.5;
    document.getElementById('prod-box-height').value = p.box_height !== undefined ? p.box_height : p.box_height_cm || 30;
    document.getElementById('prod-box-width').value = p.box_width !== undefined ? p.box_width : p.box_width_cm || 40;
    document.getElementById('prod-box-length').value = p.box_length !== undefined ? p.box_length : p.box_length_cm || 40;
    if (document.getElementById('prod-ncm')) document.getElementById('prod-ncm').value = p.ncm || '';
    if (document.getElementById('prod-fiscal-unit-value')) document.getElementById('prod-fiscal-unit-value').value = (p.fiscal_unit_value && Number(p.fiscal_unit_value) > 0) ? p.fiscal_unit_value : '';
    if (document.getElementById('prod-fiscal-origin')) document.getElementById('prod-fiscal-origin').value = String(p.fiscal_origin !== undefined && p.fiscal_origin !== null ? p.fiscal_origin : 0);

    if (titleEl) titleEl.textContent = 'Editar Produto & Regra Logística';
    if (subtitleEl) subtitleEl.textContent = `Ajustando dimensões e regras de embalagem do produto: ${p.name} (${p.code})`;
    document.getElementById('btn-form-open-stock-entry')?.classList.remove('hidden');
  } else {
    // MODO NOVO PRODUTO
    const defaultClientId = targetClientId || activeManagingClientId || null;
    await populateProductClientSelect(defaultClientId);
    if (defaultClientId) {
      form.dataset.targetClientId = defaultClientId;
    } else {
      delete form.dataset.targetClientId;
    }

    if (document.getElementById('prod-stock-qty')) document.getElementById('prod-stock-qty').value = '100';
    if (document.getElementById('prod-box-weight')) document.getElementById('prod-box-weight').value = '0.500';
    if (document.getElementById('prod-box-height')) document.getElementById('prod-box-height').value = '30';
    if (document.getElementById('prod-box-width')) document.getElementById('prod-box-width').value = '40';
    if (document.getElementById('prod-box-length')) document.getElementById('prod-box-length').value = '40';

    if (titleEl) titleEl.textContent = targetClientId ? 'Cadastrar Produto para este Cliente' : 'Cadastrar Novo Produto & Regra Logística';
    if (subtitleEl) subtitleEl.textContent = 'Cadastre as dimensões unitárias e regras de caixas/embalagens para cálculo automático de frete e cubagem.';
    document.getElementById('btn-form-open-stock-entry')?.classList.add('hidden');
  }

  switchTab('page-product-form');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeProductForm() {
  if (productFormReturnTab === 'page-client-detail' && productFormReturnClientId) {
    if (typeof openClientDetailPage === 'function') {
      openClientDetailPage(productFormReturnClientId);
    } else {
      switchTab('page-client-detail');
    }
  } else {
    switchTab('tab-products');
  }
}

async function editProduct(productId) {
  openProductForm(productId);
}

window.openProductForm = openProductForm;
window.closeProductForm = closeProductForm;
window.editProduct = editProduct;

async function deleteProduct(productId) {
  if (!confirm('Tem certeza que deseja excluir este produto?')) return;

  try {
    const res = await fetch(`/api/products/${productId}`, { method: 'DELETE' });
    if (!res.ok) {
      const errData = await res.json();
      showToast('Erro ao excluir produto: ' + (errData.error || 'Falha no servidor'), 'error');
      return;
    }
    showToast('Produto excluído com sucesso!', 'success');
    await loadProducts();
  } catch (err) {
    showToast('Erro de conexão ao excluir produto.', 'error');
  }
}

function openModal(id) {
  // Fechar outros modais antes de abrir o novo para evitar sobreposição
  closeAllModals();
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.remove('hidden');
  }
}

function closeModal(id) {
  if (id) {
    document.getElementById(id)?.classList.add('hidden');
  } else {
    closeAllModals();
  }
}

function closeAllModals() {
  document.querySelectorAll('.modal-backdrop').forEach(modal => {
    modal.classList.add('hidden');
  });
}

// Global Event Listeners para Fechar Modais (ESC key + Clicar no Fundo Escuro)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeAllModals();
  }
});

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-backdrop')) {
    closeAllModals();
  }
});

function showPackagesSummaryModal(pkgData) {
  const container = document.getElementById('packages-summary-content');
  container.innerHTML = `
    <div style="margin-bottom: 1rem; background: var(--primary-light); padding: 1rem; border-radius: 8px; color: var(--primary-text);">
      <strong>Total de Volumes (Caixas):</strong> ${pkgData.total_packages} volume(s)<br>
      <strong>Peso Total da Remessa:</strong> ${pkgData.total_weight_kg.toFixed(3)} kg
    </div>

    <h4 style="margin-bottom: 0.5rem;">Detalhamento das Embalagens Padrão:</h4>
    ${pkgData.packages.map((pkg, idx) => `
      <div style="border: 1px solid var(--border-color); border-radius: 8px; padding: 0.85rem; margin-bottom: 0.5rem; font-size: 0.88rem;">
        <strong>Volume #${idx + 1}:</strong> Caixa ${pkg.length_cm}x${pkg.width_cm}x${pkg.height_cm} cm | Peso: <strong>${pkg.weight_kg.toFixed(3)} kg</strong>
      </div>
    `).join('')}
  `;
  openModal('modal-packages-summary');
}

/* ==========================================================================
   7. GESTÃO DE MEUS ENDEREÇOS
   ========================================================================== */
let cachedAddresses = [];

async function loadAddresses() {
  const container = document.getElementById('addresses-cards-container');
  if (!container) return;

  try {
    const res = await fetch('/api/addresses');
    const data = await res.json();
    cachedAddresses = data.addresses || [];
    window.cachedAddresses = cachedAddresses;

    renderAddressesCards(cachedAddresses);
  } catch (err) {
    console.error('Erro ao carregar endereços:', err);
  }
}

function renderAddressesCards(addresses) {
  const container = document.getElementById('addresses-cards-container');
  if (!container) return;

  if (!addresses || addresses.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 3rem 1.5rem;">
        <h3 style="color: var(--text-primary); font-weight: 700; margin-bottom: 0.25rem;">Nenhum endereço cadastrado ainda</h3>
        <p style="color: var(--text-muted); font-size: 0.88rem; margin-bottom: 1.25rem;">Cadastre seus endereços de entrega frequentes para agilizar o envio dos seus pedidos.</p>
        <button class="btn btn-primary" onclick="openAddressFormModal()">Cadastrar Primeiro Endereço</button>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="addresses-list">
      ${addresses.map(addr => `
        <div class="address-list-item">
          <div class="address-list-info">
            <div class="address-list-header">
              <span class="address-list-title">${addr.title || 'Endereço'}</span>
              ${addr.recipient_name ? `<span class="address-list-badge-recipient">${addr.recipient_name}</span>` : ''}
              ${addr.cep ? `<span class="address-list-badge-cep">CEP: ${addr.cep}</span>` : ''}
            </div>
            <div class="address-list-details">
              ${addr.address || ''}${addr.number ? ', nº ' + addr.number : ''} ${addr.complement ? '(' + addr.complement + ')' : ''} ${addr.neighborhood ? '— Bairro ' + addr.neighborhood + ' — ' : '— '}${addr.city || ''} / ${addr.state || ''}
            </div>
          </div>
          <div class="address-list-actions">
            <button class="btn btn-success btn-sm" onclick="useAddressForShipment(${addr.id})" title="Usar este endereço no envio">Usar para Envio</button>
            <button class="btn btn-secondary btn-sm" onclick="openAddressFormModal(${addr.id})" title="Editar Endereço">Editar</button>
            <button class="btn btn-danger btn-sm" onclick="deleteAddress(event, ${addr.id})" title="Excluir Endereço">Excluir</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function openAddressFormModal(addressId = null) {
  const form = document.getElementById('form-address-edit');
  if (form) form.reset();

  document.getElementById('address-id').value = '';
  document.getElementById('address-form-modal-title').textContent = 'Cadastrar Novo Endereço';

  if (addressId) {
    const addr = cachedAddresses.find(a => a.id === addressId);
    if (addr) {
      document.getElementById('address-id').value = addr.id;
      document.getElementById('addr-title').value = addr.title || '';
      document.getElementById('addr-recipient').value = addr.recipient_name || '';
      document.getElementById('addr-cep').value = addr.cep || '';
      document.getElementById('addr-street').value = addr.address || '';
      document.getElementById('addr-number').value = addr.number || '';
      document.getElementById('addr-bairro').value = addr.neighborhood || '';
      document.getElementById('addr-city').value = addr.city || '';
      document.getElementById('addr-uf').value = addr.state || '';
      document.getElementById('addr-complement').value = addr.complement || '';
      document.getElementById('address-form-modal-title').textContent = 'Editar Endereço';
    }
  }

  openModal('modal-address-form');
}

async function saveAddressForm(e) {
  if (e) e.preventDefault();

  const id = document.getElementById('address-id').value;
  const targetClientId = (currentAuthUser && currentAuthUser.role === 'client') ? currentAuthUser.id : null;
  const payload = {
    client_id: targetClientId,
    title: document.getElementById('addr-title').value.trim(),
    recipient_name: document.getElementById('addr-recipient').value.trim(),
    cep: document.getElementById('addr-cep').value.trim(),
    address: document.getElementById('addr-street').value.trim(),
    number: document.getElementById('addr-number').value.trim(),
    neighborhood: document.getElementById('addr-bairro').value.trim(),
    city: document.getElementById('addr-city').value.trim(),
    state: document.getElementById('addr-uf').value.trim(),
    complement: document.getElementById('addr-complement').value.trim()
  };

  if (!payload.title || !payload.cep) {
    showToast('Apelido e CEP são obrigatórios!', 'error');
    return;
  }

  try {
    const url = id ? `/api/addresses/${id}` : '/api/addresses';
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const contentType = res.headers.get('content-type');
    let data = {};
    if (contentType && contentType.includes('application/json')) {
      data = await res.json();
    }

    if (!res.ok) {
      showToast('Erro ao salvar: ' + (data.error || 'Falha na requisição ao servidor'), 'error');
      return;
    }

    closeModal('modal-address-form');
    showToast(id ? 'Endereço atualizado com sucesso!' : 'Novo endereço cadastrado com sucesso!', 'success');
    await loadAddresses();
  } catch (err) {
    showToast('Erro ao salvar endereço: ' + err.message, 'error');
  }
}

async function deleteAddress(eventOrId, addressIdParam) {
  let addressId = addressIdParam;
  if (typeof eventOrId === 'number') {
    addressId = eventOrId;
  } else if (eventOrId && eventOrId.stopPropagation) {
    eventOrId.stopPropagation();
  }

  if (!addressId) return;

  if (!confirm('Deseja realmente excluir este endereço cadastrado?')) return;

  try {
    const res = await fetch(`/api/addresses/${addressId}`, { method: 'DELETE' });
    const contentType = res.headers.get('content-type');
    let data = {};
    if (contentType && contentType.includes('application/json')) {
      data = await res.json();
    }

    if (!res.ok) {
      showToast('Erro ao excluir endereço: ' + (data.error || 'Falha na requisição'), 'error');
      return;
    }

    showToast('Endereço excluído com sucesso!', 'success');
    await loadAddresses();
  } catch (err) {
    showToast('Erro de comunicação ao excluir endereço: ' + err.message, 'error');
  }
}

async function openSelectSavedAddressModal() {
  if (!cachedAddresses || cachedAddresses.length === 0) {
    await loadAddresses();
  }

  const listContainer = document.getElementById('modal-select-address-list');
  if (!listContainer) return;

  if (!cachedAddresses || cachedAddresses.length === 0) {
    listContainer.innerHTML = `
      <div style="text-align: center; padding: 2rem; color: var(--text-muted);">
        Você ainda não possui endereços cadastrados.<br>
        Clique abaixo em <strong>"Novo Endereço"</strong> para cadastrar o primeiro!
      </div>
    `;
  } else {
    listContainer.innerHTML = cachedAddresses.map(addr => `
      <div class="address-select-item" onclick="selectSavedAddress(${addr.id})">
        <div>
          <div style="font-weight: 700; color: var(--text-primary); font-size: 0.95rem;">${addr.title || 'Endereço'}</div>
          <div style="font-size: 0.82rem; color: #475569; margin-top: 0.2rem;">
            <strong>${addr.recipient_name || ''}</strong> — ${addr.address || ''}, nº ${addr.number || ''} (${addr.city || ''} - ${addr.state || ''})
          </div>
          <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 0.1rem;">CEP: ${addr.cep || ''}</div>
        </div>
        <button class="btn btn-primary btn-sm" style="white-space: nowrap;">Selecionar</button>
      </div>
    `).join('');
  }

  openModal('modal-select-address');
}

function selectSavedAddress(addressId) {
  const addr = cachedAddresses.find(a => a.id === addressId);
  if (!addr) return;

  // Preencher CEP no campo de cotação
  const cepInput = document.getElementById('input-dest-cep');
  if (cepInput) cepInput.value = addr.cep || '';

  // Preencher os dados de endereço na Fase 2
  const nameInput = document.getElementById('final-input-name');
  const streetInput = document.getElementById('final-input-street');
  const numberInput = document.getElementById('final-input-number');
  const bairroInput = document.getElementById('final-input-bairro');
  const cityInput = document.getElementById('final-input-city');
  const ufInput = document.getElementById('final-input-uf');
  const complementInput = document.getElementById('final-input-complement');

  if (nameInput) nameInput.value = addr.recipient_name || '';
  if (streetInput) streetInput.value = addr.address || '';
  if (numberInput) numberInput.value = addr.number || '';
  if (bairroInput) bairroInput.value = addr.neighborhood || '';
  if (cityInput) cityInput.value = addr.city || '';
  if (ufInput) ufInput.value = addr.state || '';
  if (complementInput) complementInput.value = addr.complement || '';

  closeModal('modal-select-address');
  showToast(`Endereço <strong>"${addr.title}"</strong> selecionado e preenchido!`, 'success');
}

function useAddressForShipment(addressId) {
  switchTab('tab-cart');
  selectSavedAddress(addressId);
  // Focar na cotação de frete
  const cepInput = document.getElementById('input-dest-cep');
  if (cepInput) cepInput.focus();
}

async function fetchViaCEPAux(cep, streetId, bairroId, cityId, ufId) {
  const cleanCep = (cep || '').replace(/\D/g, '');
  if (cleanCep.length !== 8) return;

  try {
    const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.erro) return;

    if (data.logradouro && document.getElementById(streetId)) document.getElementById(streetId).value = data.logradouro;
    if (data.bairro && document.getElementById(bairroId)) document.getElementById(bairroId).value = data.bairro;
    if (data.localidade && document.getElementById(cityId)) document.getElementById(cityId).value = data.localidade;
    if (data.uf && document.getElementById(ufId)) document.getElementById(ufId).value = data.uf;
  } catch (err) {
    console.warn('Erro ao consultar ViaCEP:', err);
  }
}

/* ==========================================================================
   CARTEIRA UNIFICADA & CONTROLE DE FATURAMENTO (FLOW + LOJA VIRTUAL)
   ========================================================================== */

let windowBillingShipments = [];
let windowBillingStoreOrders = [];
let activeReceiveBillingItems = [];

async function loadBillingData() {
  try {
    const [shipmentsRes, storeOrdersRes] = await Promise.all([
      fetch('/api/billing/shipments'),
      fetch('/api/store/orders')
    ]);

    const rawShipments = shipmentsRes.ok ? await shipmentsRes.json() : [];
    // Garantir que pedidos com status operacional 'em_aberto' ou 'draft' NÃO entrem na carteira
    windowBillingShipments = Array.isArray(rawShipments)
      ? rawShipments.filter(s => !['em_aberto', 'draft', 'cancelado'].includes(s.shipment_status) && !['em_aberto', 'draft', 'cancelado'].includes(s.status))
      : [];

    const rawStoreOrders = storeOrdersRes.ok ? await storeOrdersRes.json() : [];
    // Garantir que pedidos da loja com status 'em_aberto', 'aguardando_aprovacao_mae', 'recusado_matriz' ou 'cancelado' NÃO entrem na carteira
    windowBillingStoreOrders = Array.isArray(rawStoreOrders)
      ? rawStoreOrders.filter(o => !['cancelado', 'em_aberto', 'aguardando_aprovacao_mae', 'recusado_matriz'].includes(o.status))
      : [];
    allStoreBillingOrders = windowBillingStoreOrders;

    // Calcular totais unificados (Flow + Loja)
    let flowOpen = 0;
    let flowPaid = 0;
    (windowBillingShipments || []).forEach(s => {
      const val = parseFloat(s.final_freight_price) || 0;
      if (s.payment_status === 'pago') flowPaid += val;
      else flowOpen += val;
    });

    let storeOpen = 0;
    let storePaid = 0;
    (windowBillingStoreOrders || []).forEach(o => {
      const val = parseFloat(o.total_amount) || 0;
      if (o.payment_status === 'pago') storePaid += val;
      else storeOpen += val;
    });

    const totalOpen = flowOpen + storeOpen;
    const totalPaid = flowPaid + storePaid;

    const openEl = document.getElementById('billing-total-open');
    const breakdownEl = document.getElementById('billing-open-breakdown');
    const paidEl = document.getElementById('billing-total-paid');

    if (openEl) openEl.textContent = formatCurrencyBR(totalOpen);
    if (breakdownEl) {
      breakdownEl.textContent = `(Envios Flow: ${formatCurrencyBR(flowOpen)} • Compras Loja: ${formatCurrencyBR(storeOpen)})`;
    }
    if (paidEl) paidEl.textContent = formatCurrencyBR(totalPaid);

    // Popular opções de Condição de Faturamento no filtro
    const methodSelect = document.getElementById('filter-billing-method');
    if (methodSelect) {
      const currentVal = methodSelect.value;
      const storeMethods = [...new Set((windowBillingStoreOrders || []).map(o => o.payment_method || '30 DIAS BOLETO').filter(Boolean))];
      const allMethods = ['Frete Remessa Flow', ...storeMethods];
      methodSelect.innerHTML = '<option value="">Todas as condições</option>' +
        allMethods.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
      methodSelect.value = currentVal;
    }

    renderUnifiedBillingTable();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
  } catch (err) {
    console.error('Erro ao carregar dados da carteira unificada:', err);
  }
}

function handleBillingPeriodChange(periodVal) {
  const fromEl = document.getElementById('filter-billing-date-from');
  const toEl = document.getElementById('filter-billing-date-to');

  if (periodVal !== 'custom') {
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
  }
  renderUnifiedBillingTable();
}
window.handleBillingPeriodChange = handleBillingPeriodChange;

function handleBillingCustomDateChange() {
  const periodEl = document.getElementById('filter-billing-period');
  const fromVal = document.getElementById('filter-billing-date-from')?.value || '';
  const toVal = document.getElementById('filter-billing-date-to')?.value || '';

  if ((fromVal || toVal) && periodEl) {
    periodEl.value = 'custom';
  }
  renderUnifiedBillingTable();
}
window.handleBillingCustomDateChange = handleBillingCustomDateChange;

function clearUnifiedBillingFilters() {
  const per = document.getElementById('filter-billing-period');
  const dFrom = document.getElementById('filter-billing-date-from');
  const dTo = document.getElementById('filter-billing-date-to');
  const orig = document.getElementById('filter-billing-origin');
  const stat = document.getElementById('filter-billing-status');
  const meth = document.getElementById('filter-billing-method');
  if (per) per.value = 'all';
  if (dFrom) dFrom.value = '';
  if (dTo) dTo.value = '';
  if (orig) orig.value = '';
  if (stat) stat.value = '';
  if (meth) meth.value = '';
  renderUnifiedBillingTable();
}
window.clearUnifiedBillingFilters = clearUnifiedBillingFilters;

let receiveBillingReturnTab = 'tab-billing';

function normalizeBillingPaymentStatus(rawStatus) {
  if (rawStatus === 'pago') return 'pago';
  if (rawStatus === 'aguardando_pagamento') return 'aguardando_pagamento';
  return 'em_aberto';
}

function getUnifiedApprovedBillingEntries() {
  const flowEntries = (windowBillingShipments || []).map(s => {
    const branchLabel = s.client_branch ? `[Sede ${s.client_branch}] ` : '';
    const billingTarget = s.billing_cnpj ? ` • Faturar p/: ${s.billing_name || ''} (${s.billing_cnpj})` : '';
    return {
      uid: `flow-${s.id}`,
      id: s.id,
      origin: 'flow',
      code: s.code,
      created_at: s.created_at,
      billed_at: s.billed_at,
      amount: parseFloat(s.final_freight_price) || 0,
      payment_status: normalizeBillingPaymentStatus(s.payment_status),
      payment_method: 'Frete Remessa Flow',
      client_name: `${branchLabel}${s.client_name || ''}`,
      billing_cnpj: s.billing_cnpj || '',
      billing_name: s.billing_name || '',
      nf_url: s.nf_url || '',
      nf_number: s.nf_number || '',
      boleto_url: s.boleto_url || '',
      description: `Envio de remessa — ${s.recipient_name || 'Destinatário'} (${s.dest_city || ''}/${s.dest_state || ''})${billingTarget}`
    };
  });

  const storeEntries = (windowBillingStoreOrders || []).map(o => {
    const itemsText = (o.items || []).map(it => `${it.product_name} (${it.tier_qty} pçs)`).join(', ');
    const branchLabel = o.client_branch ? `[Sede ${o.client_branch}] ` : '';
    const billingTarget = o.billing_cnpj ? ` • Faturar p/: ${o.billing_name || ''} (${o.billing_cnpj})` : '';
    return {
      uid: `store-${o.id}`,
      id: o.id,
      origin: 'store',
      code: o.code,
      created_at: o.created_at,
      billed_at: o.billed_at,
      amount: parseFloat(o.total_amount) || 0,
      payment_status: normalizeBillingPaymentStatus(o.payment_status),
      payment_method: o.payment_method || '30 DIAS BOLETO',
      client_name: `${branchLabel}${o.client_name || ''}`,
      billing_cnpj: o.billing_cnpj || '',
      billing_name: o.billing_name || '',
      nf_url: o.nf_url || '',
      nf_number: o.nf_number || '',
      boleto_url: o.boleto_url || '',
      description: `Compra Loja (${o.delivery_type === 'flow' ? 'Envio Flow' : 'Envio Direto'})${itemsText ? ' — ' + itemsText : ''}${billingTarget}`
    };
  });

  return [...flowEntries, ...storeEntries].sort((a, b) => {
    const tA = getServerTimestamp(a.created_at) || 0;
    const tB = getServerTimestamp(b.created_at) || 0;
    return tB - tA;
  });
}

function renderUnifiedBillingTable() {
  const tbody = document.getElementById('billing-shipments-tbody');
  if (!tbody) return;

  const selectAllCb = document.getElementById('billing-select-all');
  if (selectAllCb) selectAllCb.checked = false;
  updateSelectedBillingCount();

  const isAdmin = currentRole === 'admin';
  document.querySelectorAll('#tab-billing .admin-only').forEach(el => {
    if (!el.classList.contains('tab-page')) {
      if (isAdmin) el.classList.remove('hidden');
      else el.classList.add('hidden');
    }
  });

  let combined = getUnifiedApprovedBillingEntries();

  const periodFilter = document.getElementById('filter-billing-period')?.value || 'all';
  const dateFromStr = document.getElementById('filter-billing-date-from')?.value || '';
  const dateToStr = document.getElementById('filter-billing-date-to')?.value || '';
  const originFilter = document.getElementById('filter-billing-origin')?.value || '';
  const statusFilter = document.getElementById('filter-billing-status')?.value || '';
  const methodFilter = document.getElementById('filter-billing-method')?.value || '';

  // Filtro por Data / Período
  const now = new Date();
  if (periodFilter === 'today') {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    combined = combined.filter(item => {
      if (!item.created_at) return false;
      const ts = getServerTimestamp(item.created_at);
      return !isNaN(ts) && ts >= startOfToday;
    });
  } else if (periodFilter === 'this_month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    combined = combined.filter(item => {
      if (!item.created_at) return false;
      const ts = getServerTimestamp(item.created_at);
      return !isNaN(ts) && ts >= startOfMonth;
    });
  } else if (periodFilter === '7d' || periodFilter === '30d' || periodFilter === '90d') {
    const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
    const cutoff = now.getTime() - daysMap[periodFilter] * 86400000;
    combined = combined.filter(item => {
      if (!item.created_at) return false;
      const ts = getServerTimestamp(item.created_at);
      return !isNaN(ts) && ts >= cutoff;
    });
  } else if (dateFromStr || dateToStr) {
    const startTs = dateFromStr ? new Date(dateFromStr + 'T00:00:00-03:00').getTime() : null;
    const endTs = dateToStr ? new Date(dateToStr + 'T23:59:59-03:00').getTime() : null;
    combined = combined.filter(item => {
      if (!item.created_at) return false;
      const ts = getServerTimestamp(item.created_at);
      if (isNaN(ts)) return false;
      if (startTs !== null && ts < startTs) return false;
      if (endTs !== null && ts > endTs) return false;
      return true;
    });
  }

  if (originFilter) {
    combined = combined.filter(item => item.origin === originFilter);
  }
  if (statusFilter) {
    combined = combined.filter(item => item.payment_status === statusFilter);
  }
  if (methodFilter) {
    combined = combined.filter(item => item.payment_method === methodFilter);
  }

  // Atualizar indicador discreto de resumo filtrado
  const filteredSummaryEl = document.getElementById('billing-filtered-summary');
  if (filteredSummaryEl) {
    const hasAnyFilter = Boolean(
      (periodFilter && periodFilter !== 'all') ||
      dateFromStr ||
      dateToStr ||
      originFilter ||
      statusFilter ||
      methodFilter
    );
    if (hasAnyFilter) {
      const fTotal = combined.reduce((sum, it) => sum + (parseFloat(it.amount) || 0), 0);
      const fPaid = combined.filter(it => it.payment_status === 'pago').reduce((sum, it) => sum + (parseFloat(it.amount) || 0), 0);
      const fOpen = fTotal - fPaid;
      filteredSummaryEl.style.display = 'block';
      filteredSummaryEl.innerHTML = `Filtro ativo: <strong style="color:#0f172a;">${combined.length} lançamento(s)</strong> • Total no filtro: <strong style="color:#0f172a;">${formatCurrencyBR(fTotal)}</strong> (Em aberto: <span style="color:#dc2626;">${formatCurrencyBR(fOpen)}</span> | Quitado: <span style="color:#16a34a;">${formatCurrencyBR(fPaid)}</span>)`;
    } else {
      filteredSummaryEl.style.display = 'none';
      filteredSummaryEl.innerHTML = '';
    }
  }

  if (combined.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${isAdmin ? 9 : 8}" style="text-align: center; color: var(--text-muted); padding: 1.75rem; font-size: 0.76rem;">Nenhum lançamento financeiro aprovado encontrado para os filtros selecionados.</td></tr>`;
    return;
  }

  tbody.innerHTML = combined.map(item => {
    const isPaid = item.payment_status === 'pago';
    const isStore = item.origin === 'store';
    const formattedDate = formatServerDate(item.created_at);
    const priceFormatted = formatCurrencyBR(item.amount);
    const valueHTML = `<strong style="color: ${isPaid ? '#16a34a' : '#dc2626'}; font-size: 0.77rem;">${priceFormatted}</strong>`;

    const originBadgeHTML = isStore
      ? `<span style="color: #59338f; font-size: 0.72rem; font-weight: 700;">Loja</span>`
      : `<span style="color: #334155; font-size: 0.72rem; font-weight: 700;">Flow</span>`;

    const orderHTML = isStore
      ? `<button type="button" onclick="openStoreOrderDetailPage(${item.id}, 'tab-billing')"
                 style="background: none; border: none; padding: 0; color: #59338f; font-weight: 800; font-family: monospace; font-size: 0.76rem; text-decoration: underline; cursor: pointer;"
                 title="Clique para abrir o Resumo do Pedido da Loja">
           ${escapeHtml(item.code)}
         </button>`
      : `<button type="button" onclick="openShipmentDetailModal(${item.id})"
                 style="background: none; border: none; padding: 0; color: #4f46e5; font-weight: 700; font-family: monospace; font-size: 0.76rem; text-decoration: underline; cursor: pointer;"
                 title="Clique para ver os detalhes da remessa">
           ${escapeHtml(item.code)}
         </button>`;

    const methodBadgeHTML = isStore
      ? `<span style="color: #59338f; font-weight: 700; font-size: 0.71rem;">${escapeHtml(item.payment_method)}</span>`
      : `<span style="font-size: 0.71rem; color: #64748b; font-weight: 600;">Frete Flow</span>`;

    const descWithClient = (isAdmin && item.client_name)
      ? `<strong style="color: #0f172a;">${escapeHtml(item.client_name)}</strong> — ${escapeHtml(item.description)}`
      : escapeHtml(item.description);

    const checkboxHTML = isAdmin
      ? `<td style="text-align: center; padding: 0.45rem 0.35rem;">
           <input type="checkbox" class="billing-item-checkbox"
                  data-id="${item.id}"
                  data-origin="${item.origin}"
                  data-code="${escapeHtml(item.code)}"
                  data-amount="${item.amount}"
                  data-nf-number="${escapeHtml(item.nf_number || '')}"
                  data-nf-url="${escapeHtml(item.nf_url || '')}"
                  data-boleto-url="${escapeHtml(item.boleto_url || '')}"
                  data-status="${item.payment_status}"
                  onchange="updateSelectedBillingCount()" style="cursor: pointer; width: 14px; height: 14px;">
         </td>`
      : ``;

    // Coluna de Documentos: Boleto e NF (sem emojis e sem balão, apenas cor e sublinhado)
    const docsParts = [];
    if (item.boleto_url) {
      docsParts.push(`<a href="${escapeHtml(item.boleto_url)}" download target="_blank" style="color: #2563eb; font-size: 0.71rem; font-weight: 700; text-decoration: underline;" title="Baixar Boleto">Boleto</a>`);
    }
    if (item.nf_url) {
      const nfLabel = item.nf_number ? `NF ${escapeHtml(item.nf_number)}` : 'NF';
      docsParts.push(`<a href="${escapeHtml(item.nf_url)}" download target="_blank" style="color: #15803d; font-size: 0.71rem; font-weight: 700; text-decoration: underline;" title="Baixar Nota Fiscal">${nfLabel}</a>`);
    } else if (item.nf_number) {
      docsParts.push(`<span style="font-size: 0.71rem; color: #475569; font-weight: 700;">NF: ${escapeHtml(item.nf_number)}</span>`);
    }
    const docsCellHTML = docsParts.length > 0
      ? `<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">${docsParts.join('')}</div>`
      : `<span style="color: #94a3b8; font-size: 0.68rem;">Pendente</span>`;

    const toggleReopenFn = isStore
      ? `toggleStoreOrderPaymentStatus(${item.id}, 'em_aberto')`
      : `setShipmentPaymentStatus(${item.id}, 'em_aberto')`;

    const approvePayFn = isStore
      ? `toggleStoreOrderPaymentStatus(${item.id}, 'pago')`
      : `setShipmentPaymentStatus(${item.id}, 'pago')`;

    const isWaitingPay = item.payment_status === 'aguardando_pagamento';

    let statusBadgeTextHTML = '';
    if (isPaid) {
      statusBadgeTextHTML = `<span style="font-size: 0.71rem; font-weight: 700; color: #16a34a; white-space: nowrap;">Pago</span>`;
    } else if (isWaitingPay) {
      statusBadgeTextHTML = `<span style="font-size: 0.71rem; font-weight: 700; color: #d97706; white-space: nowrap;">Aguard. Pagamento</span>`;
    } else {
      statusBadgeTextHTML = `<span style="font-size: 0.71rem; font-weight: 700; color: #dc2626; white-space: nowrap;">Em Aberto</span>`;
    }

    const statusCellHTML = isAdmin
      ? `<div style="display: flex; align-items: center; gap: 5px; flex-wrap: nowrap;">
           ${statusBadgeTextHTML}
           ${!isPaid && !isWaitingPay
             ? `<button type="button" onclick="openSingleReceiveBillingModal(${item.id}, '${item.origin}')" class="btn btn-sm" style="background: #2563eb; color: #fff; font-size: 0.67rem; font-weight: 700; padding: 2px 8px; border: none; border-radius: 4px; cursor: pointer;" title="Gerar cobrança (Aguard. Pagamento) e anexar NF / Boleto">
                  Receber
                </button>`
             : ''}
           ${isWaitingPay
             ? `<button type="button" onclick="${approvePayFn}" class="btn btn-sm" style="background: #16a34a; color: #fff; font-size: 0.67rem; font-weight: 700; padding: 2px 8px; border: none; border-radius: 4px; cursor: pointer;" title="Aprovar pagamento deste pedido">
                  Aprovar
                </button>
                <button type="button" onclick="openSingleReceiveBillingModal(${item.id}, '${item.origin}')" class="btn btn-sm" style="background: #eff6ff; color: #1d4ed8; font-size: 0.65rem; font-weight: 700; padding: 2px 6px; border: 1px solid #bfdbfe; border-radius: 4px; cursor: pointer;" title="Alterar NF ou Boleto">
                  NF/Boleto
                </button>`
             : ''}
           ${isPaid
             ? `<button type="button" onclick="openSingleReceiveBillingModal(${item.id}, '${item.origin}')" class="btn btn-sm" style="background: #eff6ff; color: #1d4ed8; font-size: 0.65rem; font-weight: 700; padding: 2px 6px; border: 1px solid #bfdbfe; border-radius: 4px; cursor: pointer;" title="Ver ou alterar NF e Boleto">NF/Boleto</button>
                <button type="button" onclick="${toggleReopenFn}" class="btn btn-sm" style="background: #f8fafc; color: #64748b; font-size: 0.65rem; padding: 2px 6px; border: 1px solid #cbd5e1; border-radius: 4px; cursor: pointer;">Reabrir</button>`
             : ''}
           ${!isStore
             ? `<button type="button" onclick="deleteBillingShipment(${item.id}, '${escapeHtml(item.code)}')" class="btn btn-sm" style="background: #fff; color: #ef4444; border: 1px solid #fecaca; font-size: 0.66rem; padding: 2px 5px; border-radius: 4px; cursor: pointer;" title="Excluir lançamento">&times;</button>`
             : ''}
         </div>`
      : statusBadgeTextHTML;

    return `
      <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s ease;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
        ${checkboxHTML}
        <td style="padding: 0.48rem 0.65rem; color: #475569; white-space: nowrap;">${formattedDate}</td>
        <td style="padding: 0.48rem 0.65rem;">${originBadgeHTML}</td>
        <td style="padding: 0.48rem 0.65rem; white-space: nowrap;">${valueHTML}</td>
        <td style="padding: 0.48rem 0.65rem; white-space: nowrap;">${orderHTML}</td>
        <td style="padding: 0.48rem 0.65rem; white-space: nowrap;">${methodBadgeHTML}</td>
        <td style="padding: 0.48rem 0.65rem; color: #64748b; font-size: 0.72rem; max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(item.description)}">${descWithClient}</td>
        <td style="padding: 0.48rem 0.65rem;">${docsCellHTML}</td>
        <td style="padding: 0.48rem 0.65rem;">${statusCellHTML}</td>
      </tr>
    `;
  }).join('');
}
window.renderUnifiedBillingTable = renderUnifiedBillingTable;
window.renderBillingShipmentsTable = renderUnifiedBillingTable;

// ==========================================================================
// EXPORTAÇÃO DE EXTRATO FINANCEIRO DA CARTEIRA (EXCEL .XLSX E RELATÓRIO PDF)
// ==========================================================================

let billingExportSource = 'main';

function formatYmdLocal(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateBrFromYmd(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

function openBillingExportModal(source = 'main') {
  billingExportSource = source === 'client' ? 'client' : 'main';

  const fromInput = document.getElementById('export-billing-date-from');
  const toInput = document.getElementById('export-billing-date-to');
  const originSelect = document.getElementById('export-billing-origin');
  const statusSelect = document.getElementById('export-billing-status');
  const subtitleEl = document.getElementById('billing-export-subtitle');

  const today = new Date();
  let preFrom = '';
  let preTo = '';
  let preOrigin = '';
  let preStatus = '';

  if (billingExportSource === 'client') {
    preFrom = document.getElementById('filter-client-billing-date-from')?.value || '';
    preTo = document.getElementById('filter-client-billing-date-to')?.value || '';
    preStatus = document.getElementById('filter-client-billing-status')?.value || '';
    const clientName = document.getElementById('client-detail-name')?.textContent?.trim() || 'Cliente';
    if (subtitleEl) {
      subtitleEl.textContent = `Extrato financeiro de ${clientName} — selecione o período para baixar em Excel ou PDF.`;
    }
  } else {
    const periodVal = document.getElementById('filter-billing-period')?.value || 'all';
    preFrom = document.getElementById('filter-billing-date-from')?.value || '';
    preTo = document.getElementById('filter-billing-date-to')?.value || '';
    preOrigin = document.getElementById('filter-billing-origin')?.value || '';
    preStatus = document.getElementById('filter-billing-status')?.value || '';

    if (periodVal === 'today') {
      preFrom = formatYmdLocal(today);
      preTo = formatYmdLocal(today);
    } else if (periodVal === 'this_month') {
      preFrom = formatYmdLocal(new Date(today.getFullYear(), today.getMonth(), 1));
      preTo = formatYmdLocal(today);
    } else if (periodVal === '7d' || periodVal === '30d' || periodVal === '90d') {
      const days = periodVal === '7d' ? 7 : (periodVal === '30d' ? 30 : 90);
      const start = new Date(today.getTime() - days * 86400000);
      preFrom = formatYmdLocal(start);
      preTo = formatYmdLocal(today);
    }

    if (subtitleEl) {
      subtitleEl.textContent = 'Selecione o período desejado para gerar e baixar o relatório da carteira.';
    }
  }

  if (fromInput) fromInput.value = preFrom;
  if (toInput) toInput.value = preTo;
  if (originSelect) originSelect.value = preOrigin;
  if (statusSelect) statusSelect.value = preStatus;

  updateBillingExportPreview();

  const modal = document.getElementById('modal-billing-export');
  if (modal) modal.classList.remove('hidden');
}
window.openBillingExportModal = openBillingExportModal;

function setBillingExportQuickPeriod(preset) {
  const fromInput = document.getElementById('export-billing-date-from');
  const toInput = document.getElementById('export-billing-date-to');
  const today = new Date();

  let dFrom = '';
  let dTo = '';

  if (preset === 'this_month') {
    dFrom = formatYmdLocal(new Date(today.getFullYear(), today.getMonth(), 1));
    dTo = formatYmdLocal(today);
  } else if (preset === 'last_month') {
    const firstLast = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const lastLast = new Date(today.getFullYear(), today.getMonth(), 0);
    dFrom = formatYmdLocal(firstLast);
    dTo = formatYmdLocal(lastLast);
  } else if (preset === '30d') {
    dFrom = formatYmdLocal(new Date(today.getTime() - 30 * 86400000));
    dTo = formatYmdLocal(today);
  } else if (preset === '7d') {
    dFrom = formatYmdLocal(new Date(today.getTime() - 7 * 86400000));
    dTo = formatYmdLocal(today);
  } else {
    dFrom = '';
    dTo = '';
  }

  if (fromInput) fromInput.value = dFrom;
  if (toInput) toInput.value = dTo;
  updateBillingExportPreview();
}
window.setBillingExportQuickPeriod = setBillingExportQuickPeriod;

function getBillingExportFilteredEntries() {
  const dateFrom = document.getElementById('export-billing-date-from')?.value || '';
  const dateTo = document.getElementById('export-billing-date-to')?.value || '';
  const originFilter = document.getElementById('export-billing-origin')?.value || '';
  const statusFilter = document.getElementById('export-billing-status')?.value || '';
  const methodFilter = billingExportSource === 'main'
    ? (document.getElementById('filter-billing-method')?.value || '')
    : '';

  let list = [];
  if (billingExportSource === 'client') {
    list = Array.isArray(window._lastClientBillingCombined)
      ? window._lastClientBillingCombined.map(it => ({
          ...it,
          payment_method: it.payment_method || (it.origin === 'store' ? 'Pedido Loja' : 'Frete Remessa Flow'),
          description: it.description || it.info || '',
          client_name: it.client_name || document.getElementById('client-detail-name')?.textContent?.trim() || ''
        }))
      : [];
  } else {
    list = getUnifiedApprovedBillingEntries();
  }

  if (dateFrom || dateTo) {
    const startTs = dateFrom ? new Date(dateFrom + 'T00:00:00-03:00').getTime() : null;
    const endTs = dateTo ? new Date(dateTo + 'T23:59:59-03:00').getTime() : null;
    list = list.filter(item => {
      if (!item.created_at) return false;
      const ts = getServerTimestamp(item.created_at);
      if (isNaN(ts)) return false;
      if (startTs !== null && ts < startTs) return false;
      if (endTs !== null && ts > endTs) return false;
      return true;
    });
  }

  if (originFilter) list = list.filter(item => item.origin === originFilter);
  if (statusFilter) list = list.filter(item => item.payment_status === statusFilter);
  if (methodFilter) list = list.filter(item => item.payment_method === methodFilter);

  return {
    items: list,
    filters: { dateFrom, dateTo, originFilter, statusFilter, methodFilter }
  };
}

function updateBillingExportPreview() {
  const { items } = getBillingExportFilteredEntries();

  let total = 0;
  let open = 0;
  let paid = 0;
  items.forEach(it => {
    const val = parseFloat(it.amount) || 0;
    total += val;
    if (it.payment_status === 'pago') paid += val;
    else open += val;
  });

  const countEl = document.getElementById('billing-export-preview-count');
  const totalEl = document.getElementById('billing-export-preview-total');
  const openEl = document.getElementById('billing-export-preview-open');
  const paidEl = document.getElementById('billing-export-preview-paid');

  if (countEl) countEl.textContent = `${items.length} lançamento(s)`;
  if (totalEl) totalEl.textContent = formatCurrencyBR(total);
  if (openEl) openEl.textContent = formatCurrencyBR(open);
  if (paidEl) paidEl.textContent = formatCurrencyBR(paid);
}
window.updateBillingExportPreview = updateBillingExportPreview;

async function exportBillingStatementExcel() {
  const { items, filters } = getBillingExportFilteredEntries();
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    return showToast('A Data Inicial não pode ser maior que a Data Final.', 'warning');
  }
  if (items.length === 0) {
    return showToast('Nenhum lançamento encontrado para o período selecionado.', 'warning');
  }

  const btn = document.getElementById('btn-export-billing-xlsx');
  const originalHTML = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Gerando Excel...</span>';
  }

  try {
    const params = new URLSearchParams();
    if (filters.dateFrom) params.set('date_from', filters.dateFrom);
    if (filters.dateTo) params.set('date_to', filters.dateTo);
    if (filters.originFilter) params.set('origin', filters.originFilter);
    if (filters.statusFilter) params.set('status', filters.statusFilter);
    if (filters.methodFilter) params.set('method', filters.methodFilter);
    if (billingExportSource === 'client' && window._lastClientBillingClientId) {
      params.set('client_id', String(window._lastClientBillingClientId));
    }

    const res = await fetch(`/api/billing/export-statement?${params.toString()}`);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Erro ao gerar arquivo Excel.');
    }

    const blob = await res.blob();
    const slug = (filters.dateFrom || filters.dateTo)
      ? `${filters.dateFrom || 'inicio'}_a_${filters.dateTo || 'hoje'}`
      : formatYmdLocal(new Date());
    const fileName = `extrato-carteira-${slug}.xlsx`;

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);

    showToast('Extrato Excel (.xlsx) baixado com sucesso!', 'success');
    closeModal('modal-billing-export');
  } catch (err) {
    console.error('Erro ao baixar extrato Excel:', err);
    showToast(err.message || 'Não foi possível baixar o extrato.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHTML;
    }
  }
}
window.exportBillingStatementExcel = exportBillingStatementExcel;

function exportBillingStatementPDF() {
  const { items, filters } = getBillingExportFilteredEntries();
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    return showToast('A Data Inicial não pode ser maior que a Data Final.', 'warning');
  }
  if (items.length === 0) {
    return showToast('Nenhum lançamento encontrado para o período selecionado.', 'warning');
  }

  const printWin = window.open('', '_blank', 'width=1024,height=820');
  if (!printWin) {
    return showToast('Permita pop-ups no navegador para gerar o relatório PDF do extrato.', 'warning');
  }

  let periodLabel = 'Todo o período';
  if (filters.dateFrom && filters.dateTo) {
    periodLabel = `${formatDateBrFromYmd(filters.dateFrom)} até ${formatDateBrFromYmd(filters.dateTo)}`;
  } else if (filters.dateFrom) {
    periodLabel = `A partir de ${formatDateBrFromYmd(filters.dateFrom)}`;
  } else if (filters.dateTo) {
    periodLabel = `Até ${formatDateBrFromYmd(filters.dateTo)}`;
  }

  const accountLabel = billingExportSource === 'client'
    ? (document.getElementById('client-detail-name')?.textContent?.trim() || 'Cliente')
    : (currentRole === 'admin'
        ? 'Todos os Clientes (Visão Administrativa)'
        : `${currentAuthUser?.name || 'Cliente'}${currentAuthUser?.cnpj_cpf ? ' — ' + currentAuthUser.cnpj_cpf : ''}`);

  let totalGeral = 0;
  let totalOpen = 0;
  let totalWaiting = 0;
  let totalPaid = 0;
  let totalFlow = 0;
  let totalStore = 0;

  items.forEach(it => {
    const val = parseFloat(it.amount) || 0;
    totalGeral += val;
    if (it.payment_status === 'pago') totalPaid += val;
    else if (it.payment_status === 'aguardando_pagamento') totalWaiting += val;
    else totalOpen += val;

    if (it.origin === 'store') totalStore += val;
    else totalFlow += val;
  });

  const statusMeta = {
    pago: { label: 'Pago', color: '#15803d', bg: '#dcfce7' },
    aguardando_pagamento: { label: 'Aguard. Pagamento', color: '#b45309', bg: '#fef3c7' },
    em_aberto: { label: 'Em Aberto', color: '#b91c1c', bg: '#fee2e2' }
  };

  const isAdminView = currentRole === 'admin' && billingExportSource !== 'client';
  const generatedAt = formatServerDateTime(new Date(), { dateStyle: 'short', timeStyle: 'short' });

  const rowsHtml = items.map(it => {
    const dt = formatServerDate(it.created_at);
    const st = statusMeta[it.payment_status] || statusMeta.em_aberto;
    const originText = it.origin === 'store' ? 'Loja Virtual' : 'Envio Flow';
    const desc = (isAdminView && it.client_name)
      ? `<strong>${escapeHtml(it.client_name)}</strong> — ${escapeHtml(it.description || '')}`
      : escapeHtml(it.description || '');
    const nfText = it.nf_number ? `NF ${escapeHtml(it.nf_number)}` : (it.nf_url ? 'Anexada' : '-');

    return `
      <tr>
        <td style="white-space: nowrap;">${dt}</td>
        <td style="white-space: nowrap; font-weight: 700; color: ${it.origin === 'store' ? '#59338f' : '#334155'};">${originText}</td>
        <td style="white-space: nowrap; font-family: monospace; font-weight: 700;">${escapeHtml(it.code || '-')}</td>
        <td style="white-space: nowrap;">${escapeHtml(it.payment_method || '-')}</td>
        <td>${desc}</td>
        <td style="white-space: nowrap;">${nfText}</td>
        <td style="white-space: nowrap;">
          <span style="display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; color: ${st.color}; background: ${st.bg};">${st.label}</span>
        </td>
        <td style="white-space: nowrap; text-align: right; font-weight: 800; color: ${it.payment_status === 'pago' ? '#15803d' : '#0f172a'};">${formatCurrencyBR(it.amount)}</td>
      </tr>
    `;
  }).join('');

  printWin.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <title>Extrato Financeiro — Personaliza Flow (${escapeHtml(periodLabel)})</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 18px; background: #fff; font-size: 11px; line-height: 1.4; }
        .no-print { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px dashed #cbd5e1; }
        .no-print button { padding: 7px 14px; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer; }
        .btn-print { background: #59338f; color: #fff; border: none; }
        .btn-close { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
        .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2.5px solid #59338f; padding-bottom: 12px; margin-bottom: 14px; }
        .brand { display: flex; align-items: center; gap: 12px; }
        .brand img { height: 34px; object-fit: contain; }
        .doc-meta { text-align: right; }
        .doc-meta h1 { margin: 0; font-size: 16px; font-weight: 800; color: #59338f; letter-spacing: -0.2px; }
        .doc-meta p { margin: 2px 0 0 0; font-size: 11px; color: #475569; }
        .info-strip { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 14px; }
        .info-strip div { font-size: 11px; color: #334155; }
        .info-strip strong { color: #0f172a; }
        .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
        .kpi-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; background: #ffffff; }
        .kpi-label { font-size: 10px; text-transform: uppercase; font-weight: 700; color: #64748b; margin-bottom: 3px; }
        .kpi-value { font-size: 15px; font-weight: 800; }
        .kpi-sub { font-size: 10px; color: #64748b; margin-top: 2px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
        th { background: #2d174d; color: #fff; text-align: left; padding: 7px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; }
        td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; font-size: 11px; vertical-align: top; }
        tbody tr:nth-child(even) { background: #f8fafc; }
        tfoot td { background: #f1f5f9; font-weight: 800; border-top: 2px solid #cbd5e1; padding: 8px; font-size: 12px; }
        .footer { display: flex; justify-content: space-between; font-size: 10px; color: #64748b; margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print">
        <button type="button" class="btn-close" onclick="window.close()">Fechar</button>
        <button type="button" class="btn-print" onclick="window.print()">Imprimir / Salvar em PDF</button>
      </div>

      <div class="header">
        <div class="brand">
          <img src="${window.location.origin}/images/logo2.png" alt="Personaliza Flow" onerror="this.style.display='none'">
        </div>
        <div class="doc-meta">
          <h1>EXTRATO FINANCEIRO — CARTEIRA</h1>
          <p>Período: <strong>${escapeHtml(periodLabel)}</strong> • Emitido em ${escapeHtml(generatedAt)}</p>
        </div>
      </div>

      <div class="info-strip">
        <div><strong>Conta / Cliente:</strong> ${escapeHtml(accountLabel)}</div>
        <div><strong>Lançamentos:</strong> ${items.length} registro(s)</div>
        <div><strong>Detalhamento:</strong> Envios Flow: ${formatCurrencyBR(totalFlow)} • Loja Virtual: ${formatCurrencyBR(totalStore)}</div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Total no Período</div>
          <div class="kpi-value" style="color: #0f172a;">${formatCurrencyBR(totalGeral)}</div>
          <div class="kpi-sub">${items.length} lançamento(s)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Em Aberto</div>
          <div class="kpi-value" style="color: #dc2626;">${formatCurrencyBR(totalOpen)}</div>
          <div class="kpi-sub">Pendente de faturamento</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Aguard. Pagamento</div>
          <div class="kpi-value" style="color: #d97706;">${formatCurrencyBR(totalWaiting)}</div>
          <div class="kpi-sub">Boleto / NF emitidos</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Quitado</div>
          <div class="kpi-value" style="color: #16a34a;">${formatCurrencyBR(totalPaid)}</div>
          <div class="kpi-sub">Pagamentos confirmados</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Origem</th>
            <th>Pedido / Remessa</th>
            <th>Condição</th>
            <th>Descrição / Detalhes</th>
            <th>NF</th>
            <th>Status</th>
            <th style="text-align: right;">Valor</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="7">TOTAL GERAL (${items.length} lançamento(s))</td>
            <td style="text-align: right; color: #59338f;">${formatCurrencyBR(totalGeral)}</td>
          </tr>
        </tfoot>
      </table>

      <div class="footer">
        <span>Personaliza Flow — Relatório Financeiro da Carteira Unificada</span>
        <span>Documento gerado eletronicamente em ${escapeHtml(generatedAt)}</span>
      </div>

      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 350);
        };
      </script>
    </body>
    </html>
  `);
  printWin.document.close();
  closeModal('modal-billing-export');
}
window.exportBillingStatementPDF = exportBillingStatementPDF;

function toggleSelectAllBillingShipments(checked) {
  const checkboxes = document.querySelectorAll('.billing-item-checkbox');
  checkboxes.forEach(cb => cb.checked = checked);
  updateSelectedBillingCount();
}

function updateSelectedBillingCount() {
  const selected = document.querySelectorAll('.billing-item-checkbox:checked');
  const countEl = document.getElementById('billing-selected-count');
  const batchBar = document.getElementById('billing-batch-bar');

  if (countEl) countEl.textContent = selected.length;
  if (batchBar) {
    batchBar.style.display = selected.length > 0 ? 'inline-flex' : 'none';
  }
}

function getSelectedBillingShipmentIds() {
  const selected = document.querySelectorAll('.billing-item-checkbox:checked');
  return Array.from(selected).map(cb => parseInt(cb.getAttribute('data-id'), 10));
}

function openSingleReceiveBillingModal(itemId, origin) {
  let found = null;
  if (origin === 'store') {
    const o = (windowBillingStoreOrders || []).find(x => x.id === itemId) || (allStoreBillingOrders || []).find(x => x.id === itemId);
    if (o) {
      found = {
        id: o.id,
        origin: 'store',
        code: o.code,
        amount: parseFloat(o.total_amount) || 0,
        nf_number: o.nf_number || '',
        nf_url: o.nf_url || '',
        boleto_url: o.boleto_url || '',
        payment_status: o.payment_status || 'em_aberto'
      };
    }
  } else {
    const s = (windowBillingShipments || []).find(x => x.id === itemId);
    if (s) {
      found = {
        id: s.id,
        origin: 'flow',
        code: s.code,
        amount: parseFloat(s.final_freight_price) || 0,
        nf_number: s.nf_number || '',
        nf_url: s.nf_url || '',
        boleto_url: s.boleto_url || '',
        payment_status: s.payment_status || 'em_aberto'
      };
    }
  }

  if (!found && Array.isArray(window._lastClientBillingCombined)) {
    const cItem = window._lastClientBillingCombined.find(x => x.id === itemId && x.origin === origin);
    if (cItem) {
      found = {
        id: cItem.id,
        origin: cItem.origin,
        code: cItem.code,
        amount: cItem.amount || 0,
        nf_number: cItem.nf_number || '',
        nf_url: cItem.nf_url || '',
        boleto_url: cItem.boleto_url || '',
        payment_status: cItem.payment_status || 'em_aberto'
      };
    }
  }

  if (!found) {
    found = { id: itemId, origin: origin || 'flow', code: `#${itemId}`, amount: 0, nf_number: '', nf_url: '', boleto_url: '', payment_status: 'em_aberto' };
  }

  openReceiveBillingModalWithItems([found]);
}
window.openSingleReceiveBillingModal = openSingleReceiveBillingModal;

function openReceiveBillingModalFromSelection(source = 'main') {
  const selector = source === 'client' ? '.client-billing-item-checkbox:checked' : '.billing-item-checkbox:checked';
  const checked = document.querySelectorAll(selector);
  if (!checked || checked.length === 0) {
    showToast('Selecione pelo menos um pedido para receber ou cobrar.', 'warning');
    return;
  }

  const items = Array.from(checked).map(cb => ({
    id: parseInt(cb.getAttribute('data-id'), 10),
    origin: cb.getAttribute('data-origin') || 'flow',
    code: cb.getAttribute('data-code') || '',
    amount: parseFloat(cb.getAttribute('data-amount')) || 0,
    nf_number: cb.getAttribute('data-nf-number') || '',
    nf_url: cb.getAttribute('data-nf-url') || '',
    boleto_url: cb.getAttribute('data-boleto-url') || '',
    payment_status: cb.getAttribute('data-status') || 'em_aberto'
  }));

  openReceiveBillingModalWithItems(items);
}
window.openReceiveBillingModalFromSelection = openReceiveBillingModalFromSelection;

function openReceiveBillingModalWithItems(items) {
  activeReceiveBillingItems = items || [];
  const form = document.getElementById('form-billing-receive');
  if (form) form.reset();

  // Identifica de qual página o usuário veio para retornar sem usar popup
  const activePage = document.querySelector('.tab-page:not(.hidden)');
  if (activePage && activePage.id === 'page-client-detail') {
    receiveBillingReturnTab = 'page-client-detail';
  } else if (activePage && activePage.id !== 'page-billing-receive') {
    receiveBillingReturnTab = activePage.id;
  } else {
    receiveBillingReturnTab = 'tab-billing';
  }

  const backLabel = document.getElementById('receive-billing-back-label');
  if (backLabel) {
    backLabel.textContent = receiveBillingReturnTab === 'page-client-detail'
      ? 'Voltar para Carteira do Cliente'
      : 'Voltar para Carteira';
  }

  const countEl = document.getElementById('receive-modal-count');
  const totalEl = document.getElementById('receive-modal-total');
  const listEl = document.getElementById('receive-modal-items-list');
  const nfNumInput = document.getElementById('receive-nf-number');
  const statusInput = document.getElementById('receive-payment-status');
  const existingNfInfo = document.getElementById('receive-existing-nf-info');
  const existingBoletoInfo = document.getElementById('receive-existing-boleto-info');

  const totalAmount = activeReceiveBillingItems.reduce((acc, it) => acc + (parseFloat(it.amount) || 0), 0);
  if (countEl) countEl.textContent = activeReceiveBillingItems.length;
  if (totalEl) totalEl.textContent = formatCurrencyBR(totalAmount);

  if (listEl) {
    listEl.innerHTML = activeReceiveBillingItems.map(it => `
      <div style="display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px dashed #e2e8f0;">
        <span><strong style="font-family: monospace;">${escapeHtml(it.code)}</strong> (${it.origin === 'store' ? 'Loja Virtual' : 'Envio Flow'})</span>
        <strong>${formatCurrencyBR(it.amount)}</strong>
      </div>
    `).join('');
  }

  const first = activeReceiveBillingItems[0] || {};
  if (nfNumInput) nfNumInput.value = first.nf_number || '';
  if (statusInput) {
    statusInput.value = 'aguardando_pagamento';
  }

  if (existingNfInfo) {
    if (first.nf_url) {
      existingNfInfo.style.display = 'block';
      existingNfInfo.innerHTML = `Já possui NF anexada (<a href="${escapeHtml(first.nf_url)}" target="_blank" style="color: #15803d; font-weight: 700;">Ver atual</a>). Envie outro arquivo apenas se quiser substituir.`;
    } else {
      existingNfInfo.style.display = 'none';
      existingNfInfo.innerHTML = '';
    }
  }

  if (existingBoletoInfo) {
    if (first.boleto_url) {
      existingBoletoInfo.style.display = 'block';
      existingBoletoInfo.innerHTML = `Já possui Boleto anexado (<a href="${escapeHtml(first.boleto_url)}" target="_blank" style="color: #1d4ed8; font-weight: 700;">Ver atual</a>). Envie outro arquivo apenas se quiser substituir.`;
    } else {
      existingBoletoInfo.style.display = 'none';
      existingBoletoInfo.innerHTML = '';
    }
  }

  switchTab('page-billing-receive');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeReceiveBillingPage() {
  switchTab(receiveBillingReturnTab || 'tab-billing');
}
window.closeReceiveBillingPage = closeReceiveBillingPage;

async function submitReceiveBillingForm(e) {
  if (e) e.preventDefault();
  if (!activeReceiveBillingItems || activeReceiveBillingItems.length === 0) return;

  const btn = document.getElementById('btn-submit-receive-billing');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Salvando...';
  }

  try {
    const formData = new FormData();
    formData.append('items', JSON.stringify(activeReceiveBillingItems.map(i => ({ id: i.id, origin: i.origin }))));
    formData.append('nf_number', document.getElementById('receive-nf-number')?.value.trim() || '');
    // Sempre que gerar um receber ele fica com status de Aguard. Pagamento
    formData.append('payment_status', 'aguardando_pagamento');

    const nfFile = document.getElementById('receive-nf-file')?.files[0];
    const boletoFile = document.getElementById('receive-boleto-file')?.files[0];
    if (nfFile) formData.append('nf_file', nfFile);
    if (boletoFile) formData.append('boleto_file', boletoFile);

    const res = await fetch('/api/billing/receive', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar recebimento/cobrança.');

    showToast(data.message || 'Cobrança gerada (Aguard. Pagamento) com sucesso!', 'success');
    closeReceiveBillingPage();

    await loadBillingData();
    if (activeManagingClientId) {
      await loadClientBilling(activeManagingClientId);
    }
    if (typeof loadClients === 'function') {
      await loadClients();
    }
    if (typeof loadInvoicesNfData === 'function') {
      loadInvoicesNfData();
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Gerar Recebimento (Aguard. Pagamento)';
    }
  }
}
window.submitReceiveBillingForm = submitReceiveBillingForm;

async function loadInvoicesNfData() {
  await loadBillingData();
  renderInvoicesNfTable();
}
window.loadInvoicesNfData = loadInvoicesNfData;

function renderInvoicesNfTable() {
  const tbody = document.getElementById('invoices-nf-tbody');
  if (!tbody) return;

  const searchVal = (document.getElementById('filter-nf-search')?.value || '').trim().toLowerCase();
  const originVal = document.getElementById('filter-nf-origin')?.value || '';

  // Mostra todos os lançamentos aprovados que possuem NF anexada (ou número de NF / Boleto) ou permite consultar todos os faturados
  let entries = getUnifiedApprovedBillingEntries().filter(item => item.nf_url || item.nf_number || item.boleto_url);

  if (originVal) {
    entries = entries.filter(item => item.origin === originVal);
  }
  if (searchVal) {
    entries = entries.filter(item =>
      (item.nf_number || '').toLowerCase().includes(searchVal) ||
      (item.code || '').toLowerCase().includes(searchVal) ||
      (item.client_name || '').toLowerCase().includes(searchVal) ||
      (item.description || '').toLowerCase().includes(searchVal)
    );
  }

  if (entries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2rem; color: #64748b; font-size: 0.78rem;">Nenhuma Nota Fiscal emitida/anexada encontrada para os filtros selecionados.</td></tr>`;
    return;
  }

  tbody.innerHTML = entries.map(item => {
    const isStore = item.origin === 'store';
    const isPaid = item.payment_status === 'pago';
    const dateStr = formatServerDate(item.billed_at || item.created_at);
    const nfBadge = item.nf_number
      ? `<strong style="font-family: monospace; color: #0f172a; font-size: 0.8rem;">${escapeHtml(item.nf_number)}</strong>`
      : `<span style="color: #64748b; font-size: 0.74rem;">NF Anexada</span>`;

    const orderBtn = isStore
      ? `<button type="button" onclick="openStoreOrderDetailPage(${item.id}, 'tab-invoices-nf')" style="background: none; border: none; padding: 0; color: #59338f; font-weight: 800; font-family: monospace; font-size: 0.78rem; text-decoration: underline; cursor: pointer;">${escapeHtml(item.code)}</button>`
      : `<button type="button" onclick="openShipmentDetailModal(${item.id})" style="background: none; border: none; padding: 0; color: #4f46e5; font-weight: 700; font-family: monospace; font-size: 0.78rem; text-decoration: underline; cursor: pointer;">${escapeHtml(item.code)}</button>`;

    const originBadge = isStore
      ? `<span style="color: #59338f; font-size: 0.74rem; font-weight: 700;">Loja Virtual</span>`
      : `<span style="color: #334155; font-size: 0.74rem; font-weight: 700;">Envio Flow</span>`;

    const clientAndDesc = item.client_name
      ? `<strong>${escapeHtml(item.client_name)}</strong> — ${escapeHtml(item.description)}`
      : escapeHtml(item.description);

    return `
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 0.55rem 0.75rem;">${nfBadge}</td>
        <td style="padding: 0.55rem 0.75rem; color: #475569;">${dateStr}</td>
        <td style="padding: 0.55rem 0.75rem;">${orderBtn}</td>
        <td style="padding: 0.55rem 0.75rem;">${originBadge}</td>
        <td style="padding: 0.55rem 0.75rem; color: #475569; max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${clientAndDesc}</td>
        <td style="padding: 0.55rem 0.75rem; font-weight: 700; color: #0f172a;">${formatCurrencyBR(item.amount)}</td>
        <td style="padding: 0.55rem 0.75rem;">
          <span style="font-weight: 700; color: ${isPaid ? '#16a34a' : (item.payment_status === 'aguardando_pagamento' ? '#d97706' : '#dc2626')}; font-size: 0.74rem;">
            ${isPaid ? 'Pago' : (item.payment_status === 'aguardando_pagamento' ? 'Aguard. Pagamento' : 'Em Aberto')}
          </span>
        </td>
        <td style="padding: 0.55rem 0.75rem; text-align: right;">
          <div style="display: inline-flex; gap: 6px; align-items: center;">
            ${item.nf_url
              ? `<a href="${escapeHtml(item.nf_url)}" download target="_blank" style="background: #16a34a; color: #ffffff; font-size: 0.7rem; font-weight: 700; padding: 4px 10px; border-radius: 5px; text-decoration: none;">Baixar NF</a>`
              : ''}
            ${item.boleto_url
              ? `<a href="${escapeHtml(item.boleto_url)}" download target="_blank" style="background: #2563eb; color: #ffffff; font-size: 0.7rem; font-weight: 700; padding: 4px 10px; border-radius: 5px; text-decoration: none;">Baixar Boleto</a>`
              : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}
window.renderInvoicesNfTable = renderInvoicesNfTable;

async function batchSetPaymentStatus(targetStatus) {
  const selected = document.querySelectorAll('.billing-item-checkbox:checked');
  if (selected.length === 0) {
    showToast('Selecione pelo menos um lançamento para dar baixa.', 'warning');
    return;
  }

  const flowIds = [];
  const storeIds = [];
  selected.forEach(cb => {
    const id = parseInt(cb.getAttribute('data-id'), 10);
    const orig = cb.getAttribute('data-origin') || 'flow';
    if (orig === 'store') storeIds.push(id);
    else flowIds.push(id);
  });

  try {
    if (flowIds.length > 0) {
      await fetch('/api/billing/shipments/update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shipment_ids: flowIds, payment_status: targetStatus })
      });
    }
    if (storeIds.length > 0) {
      await Promise.all(storeIds.map(id =>
        fetch(`/api/store/orders/${id}/payment-status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payment_status: targetStatus })
        })
      ));
    }

    showToast('Status financeiro atualizado para os lançamentos selecionados!', 'success');
    await loadBillingData();
    if (activeManagingClientId) {
      await loadClientBilling(activeManagingClientId);
    }
    if (typeof loadClients === 'function') {
      await loadClients();
    }
  } catch (err) {
    showToast('Erro ao comunicar com o servidor.', 'error');
  }
}

async function setShipmentPaymentStatus(shipmentId, targetStatus) {
  try {
    const res = await fetch('/api/billing/shipments/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_ids: [shipmentId], payment_status: targetStatus })
    });

    const data = await res.json();
    if (!res.ok) {
      showToast('Erro: ' + (data.error || 'Não foi possível atualizar'), 'error');
      return;
    }

    showToast(targetStatus === 'pago' ? 'Baixa efetuada com sucesso!' : 'Lançamento marcado como Em Aberto!', 'success');
    await loadBillingData();
    if (activeManagingClientId) {
      await loadClientBilling(activeManagingClientId);
    }
    if (typeof loadClients === 'function') {
      await loadClients();
    }
  } catch (err) {
    showToast('Erro de conexão ao alterar status: ' + err.message, 'error');
  }
}
window.setShipmentPaymentStatus = setShipmentPaymentStatus;
window.singleSetPaymentStatus = setShipmentPaymentStatus;

async function deleteBillingShipment(shipmentId, code) {
  if (!confirm(`Deseja realmente excluir a cobrança/lançamento ${code || ''}? Esta ação removerá a cobrança do sistema.`)) {
    return;
  }

  try {
    const res = await fetch(`/api/shipments/${shipmentId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Erro ao excluir cobrança', 'error');
      return;
    }
    showToast('Cobrança excluída com sucesso!', 'success');
    await loadBillingData();
    if (activeManagingClientId) await loadClientBilling(activeManagingClientId);
    if (typeof loadClients === 'function') await loadClients();
    if (typeof loadShipments === 'function') await loadShipments();
  } catch (err) {
    showToast('Erro ao comunicar com o servidor: ' + err.message, 'error');
  }
}
window.deleteBillingShipment = deleteBillingShipment;

async function batchDeleteBillingShipments() {
  const ids = getSelectedBillingShipmentIds();
  if (ids.length === 0) {
    showToast('Selecione pelo menos um lançamento para excluir.', 'warning');
    return;
  }

  if (!confirm(`Deseja realmente excluir os ${ids.length} lançamentos selecionados?`)) {
    return;
  }

  try {
    const res = await fetch('/api/billing/shipments/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_ids: ids })
    });

    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Erro ao excluir lançamentos', 'error');
      return;
    }

    showToast(data.message || 'Lançamentos excluídos com sucesso!', 'success');
    await loadBillingData();
    if (activeManagingClientId) await loadClientBilling(activeManagingClientId);
    if (typeof loadClients === 'function') await loadClients();
    if (typeof loadShipments === 'function') await loadShipments();
  } catch (err) {
    showToast('Erro ao comunicar com o servidor: ' + err.message, 'error');
  }
}
window.batchDeleteBillingShipments = batchDeleteBillingShipments;

function togglePaymentMenu(event, shipmentId, currentStatus) {
  event.stopPropagation();
  const existingMenu = document.getElementById('payment-dropdown-menu');
  if (existingMenu) {
    const isSame = existingMenu.getAttribute('data-id') == shipmentId;
    existingMenu.remove();
    if (isSame) return;
  }

  const button = event.currentTarget;
  const rect = button.getBoundingClientRect();
  const isPaid = currentStatus === 'pago';
  const newStatus = isPaid ? 'em_aberto' : 'pago';
  const actionLabel = isPaid ? 'Marcar como Em Aberto' : 'Confirmar Pagamento';

  const menu = document.createElement('div');
  menu.id = 'payment-dropdown-menu';
  menu.setAttribute('data-id', shipmentId);
  menu.style.cssText = `
    position: fixed;
    top: ${rect.bottom + 6}px;
    left: ${Math.min(rect.left - 40, window.innerWidth - 190)}px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
    border-radius: 10px;
    padding: 6px;
    z-index: 9999;
    min-width: 180px;
  `;

  menu.innerHTML = `
    <button type="button" onclick="confirmPaymentStatusChange(${shipmentId}, '${newStatus}')" 
            style="width: 100%; text-align: left; padding: 8px 12px; background: none; border: none; font-size: 0.83rem; font-weight: 600; color: #1e293b; cursor: pointer; border-radius: 6px; display: flex; align-items: center; gap: 8px; transition: background 0.15s ease;"
            onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='none'">
      ${actionLabel}
    </button>
  `;

  document.body.appendChild(menu);

  const closeListener = (e) => {
    if (!menu.contains(e.target) && e.target !== button && !button.contains(e.target)) {
      menu.remove();
      document.removeEventListener('click', closeListener);
    }
  };
  setTimeout(() => document.addEventListener('click', closeListener), 10);
}

async function confirmPaymentStatusChange(shipmentId, targetStatus) {
  const menu = document.getElementById('payment-dropdown-menu');
  if (menu) menu.remove();

  await singleSetPaymentStatus(shipmentId, targetStatus);
}

/* ==========================================================================
   10. GESTÃO DE CLIENTES & MULTI-TENANCY (ADMIN HUB)
   ========================================================================== */

let clientsList = [];
let activeManagingClientId = null;

async function loadClients() {
  try {
    const res = await fetch('/api/clients');
    if (!res.ok) throw new Error('Erro ao buscar clientes');
    clientsList = await res.json();
    renderClientsTable(clientsList);
    if (typeof populateShipmentClientFilter === 'function') {
      populateShipmentClientFilter(window.allDetailedShipments || []);
    }
  } catch (err) {
    console.error('Erro ao carregar clientes:', err);
  }
}

function renderClientsTable(clients) {
  const tbody = document.getElementById('clients-table-body');
  if (!tbody) return;

  if (!clients || clients.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 2rem; color: var(--text-muted);">
          Nenhum cliente cadastrado até o momento. Clique em <strong>"+ Adicionar Cliente"</strong>.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = clients.map(client => {
    const isChild = Boolean(client.parent_client_id);
    const extraAdmins = Number(client.total_extra_users) || 0;
    const extraAdminsBadge = (!isChild && extraAdmins > 0)
      ? ` • +${extraAdmins} ${extraAdmins === 1 ? 'usuário admin' : 'usuários admin'}`
      : '';
    const hierarchyTag = isChild
      ? `<div style="font-size: 0.72rem; color: #64748b; font-weight: 600;">Sede ${escapeHtml(client.branch_number || '')} • Matriz: ${escapeHtml(client.parent_name || '#' + client.parent_client_id)}</div>`
      : (client.total_branches > 0
          ? `<div style="font-size: 0.72rem; color: #59338f; font-weight: 700;">Conta Mãe (${client.total_branches} ${client.total_branches === 1 ? 'sede filha' : 'sedes filhas'})${extraAdminsBadge}</div>`
          : `<div style="font-size: 0.72rem; color: ${extraAdmins > 0 ? '#59338f' : '#64748b'}; font-weight: ${extraAdmins > 0 ? '700' : '600'};">Conta Principal${extraAdminsBadge}</div>`);

    return `
      <tr>
        <td>
          <div style="font-weight: 700;">${escapeHtml(client.name)}</div>
          ${hierarchyTag}
        </td>
        <td style="font-size: 0.82rem; color: var(--text-secondary);">${escapeHtml(client.cnpj_cpf || client.cnpj || 'Não informado')}</td>
        <td style="font-size: 0.82rem;">${escapeHtml(client.email)}</td>
        <td style="font-size: 0.82rem;">${escapeHtml(client.phone || '-')}</td>
        <td><span class="badge" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; font-weight: 700;">${client.total_products || 0} prod.</span></td>
        <td><span class="badge" style="background: rgba(148, 163, 184, 0.15); color: #94a3b8; font-weight: 700;">${client.total_shipments || 0} envios</span></td>
        <td style="font-weight: 700; color: ${(client.open_balance ?? client.total_open ?? 0) > 0 ? '#ef4444' : 'var(--text-muted)'};">
          R$ ${parseFloat(client.open_balance ?? client.total_open ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
        </td>
        <td style="font-weight: 700; color: #22c55e;">
          R$ ${parseFloat(client.paid_balance ?? client.total_paid ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="openClientDetailPage(${client.id})" style="padding: 0.3rem 0.6rem; font-size: 0.78rem;">
            Gerenciar Cliente
          </button>
          <button class="btn btn-secondary btn-sm" onclick="deleteClientAccount(${client.id}, '${escapeHtml(client.name)}')" style="padding: 0.3rem 0.5rem; font-size: 0.78rem; color: #ef4444;" title="Excluir Cliente">
            Excluir
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function openAddClientPage() {
  const form = document.getElementById('form-add-client');
  if (form) form.reset();
  switchTab('page-add-client');
}
window.openAddClientPage = openAddClientPage;
window.openAddClientModal = openAddClientPage;

function closeAddClientPage() {
  switchTab('tab-clients');
}
window.closeAddClientPage = closeAddClientPage;

async function submitAddClient(event) {
  event.preventDefault();
  const name = document.getElementById('client-name').value.trim();
  const email = document.getElementById('client-email').value.trim();
  const password = document.getElementById('client-password').value;
  const cnpj = document.getElementById('client-cnpj').value.trim();
  const phone = document.getElementById('client-phone').value.trim();
  const canAccessFinanceEl = document.getElementById('client-can-access-finance');
  const can_access_finance = canAccessFinanceEl ? (canAccessFinanceEl.checked ? 1 : 0) : 1;
  const btnSave = document.getElementById('btn-save-client');

  if (btnSave) {
    btnSave.disabled = true;
    btnSave.innerText = 'Salvando...';
  }

  try {
    const res = await fetch('/api/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, cnpj, cnpj_cpf: cnpj, phone, can_access_finance })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao cadastrar cliente.');

    showToast('Cliente cadastrado com sucesso!');
    await loadClients();
    closeAddClientPage();
  } catch (err) {
    alert(err.message);
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.innerText = 'Cadastrar Cliente';
    }
  }
}
window.submitAddClient = submitAddClient;

async function openClientDetailPage(clientId) {
  activeManagingClientId = clientId;
  let client = clientsList.find(c => c.id === clientId);
  if (!client) {
    try {
      const res = await fetch(`/api/clients/${clientId}`);
      if (res.ok) client = await res.json();
    } catch (e) {
      console.error(e);
    }
  }
  if (!client) return;

  const clientCnpj = client.cnpj_cpf || client.cnpj || '';
  const nameEl = document.getElementById('manage-client-name');
  const subEl = document.getElementById('manage-client-subtitle');
  if (nameEl) nameEl.innerText = `Gerenciar Cliente: ${client.name}`;
  if (subEl) subEl.innerText = `CNPJ/CPF: ${clientCnpj || 'Não informado'} | E-mail: ${client.email} | Telefone: ${client.phone || 'Não informado'}`;

  document.getElementById('edit-client-id').value = client.id;
  document.getElementById('edit-client-name').value = client.name;
  document.getElementById('edit-client-email').value = client.email;
  document.getElementById('edit-client-cnpj').value = clientCnpj;
  document.getElementById('edit-client-phone').value = client.phone || '';
  document.getElementById('edit-client-password').value = '';
  const editFinChk = document.getElementById('edit-client-can-access-finance');
  if (editFinChk) {
    editFinChk.checked = Number(client.can_access_finance ?? 1) !== 0;
  }

  switchClientDetailTab('products');
  switchTab('page-client-detail');

  loadClientProducts(clientId);
  loadClientBilling(clientId);
  loadClientStoreAdmin(clientId);
  if (typeof loadAdminClientBranches === 'function') {
    loadAdminClientBranches(clientId);
  }
  if (typeof loadMotherAccountUsers === 'function') {
    loadMotherAccountUsers(clientId);
  }
}
window.openClientDetailPage = openClientDetailPage;
window.openManageClientModal = openClientDetailPage;

function switchClientDetailTab(tabName) {
  const tabs = ['products', 'store', 'billing', 'branches', 'info'];
  tabs.forEach(t => {
    const btn = document.getElementById(`btn-client-tab-${t}`);
    const content = document.getElementById(`client-subtab-${t}`);
    if (btn) btn.classList.toggle('active', t === tabName);
    if (content) content.classList.toggle('hidden', t !== tabName);
  });
  if (tabName === 'billing' && activeManagingClientId) {
    loadClientBilling(activeManagingClientId);
  }
  if (tabName === 'store' && activeManagingClientId) {
    loadClientStoreAdmin(activeManagingClientId);
  }
  if (tabName === 'branches' && activeManagingClientId && typeof loadAdminClientBranches === 'function') {
    loadAdminClientBranches(activeManagingClientId);
  }
  if (tabName === 'info' && activeManagingClientId && typeof loadMotherAccountUsers === 'function') {
    loadMotherAccountUsers(activeManagingClientId);
  }
}

async function loadClientProducts(clientId) {
  const tbody = document.getElementById('client-products-tbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="5" style="text-align: center;">Carregando produtos...</td></tr>';

  try {
    const res = await fetch(`/api/products?client_id=${clientId}`);
    const prods = await res.json().catch(() => null);

    if (!res.ok || !Array.isArray(prods)) {
      const msg = (prods && prods.error) ? prods.error : `Erro HTTP ${res.status} ao carregar produtos.`;
      tbody.innerHTML = `<tr><td colspan="5" style="color: #ef4444;">Erro ao carregar produtos: ${escapeHtml(msg)}</td></tr>`;
      return;
    }

    if (prods.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Nenhum produto cadastrado para este cliente.</td></tr>';
      return;
    }

    tbody.innerHTML = prods.map(p => {
      const sq = Number(p.stock_qty) || 0;
      const badgeStyle = sq <= 0
        ? 'background: #fef2f2; color: #dc2626; border: 1px solid #fecaca;'
        : '';
      return `
      <tr>
        <td style="font-weight: 700;">${escapeHtml(p.code)}</td>
        <td>${escapeHtml(p.name)}</td>
        <td><span class="badge ${sq <= 0 ? '' : 'badge-success'}" style="${badgeStyle}">${sq} un</span></td>
        <td>${p.unit_weight || 0} kg</td>
        <td>
          <div style="display: flex; gap: 0.35rem; flex-wrap: wrap;">
            <button class="btn btn-secondary btn-sm" onclick="openStockEntryModal(${p.id})" style="background: #ecfdf5; border: 1px solid #86efac; color: #15803d; font-weight: 700;">Lançar Estoque</button>
            <button class="btn btn-secondary btn-sm" onclick="editProduct(${p.id})">Editar</button>
          </div>
        </td>
      </tr>
    `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: #ef4444;">Erro ao carregar produtos.</td></tr>`;
  }
}

async function loadClientBilling(clientId) {
  window._lastClientBillingClientId = clientId;
  const tbody = document.getElementById('client-shipments-tbody');
  const openBalEl = document.getElementById('client-open-balance');
  const paidBalEl = document.getElementById('client-paid-balance');

  if (tbody) tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 1.25rem; font-size: 0.76rem;">Carregando carteira unificada...</td></tr>';

  try {
    const [cfgRes, shipmentsRes, storeOrdersRes] = await Promise.all([
      fetch(`/api/store/client-config/${clientId}`),
      fetch(`/api/billing/shipments?client_id=${clientId}`),
      fetch(`/api/store/orders?client_id=${clientId}`)
    ]);

    if (cfgRes.ok) {
      currentClientStoreConfig = await cfgRes.json();
      renderClientPaymentMethodsTags();
    }

    const rawShipments = shipmentsRes.ok ? await shipmentsRes.json() : [];
    const shipments = Array.isArray(rawShipments)
      ? rawShipments.filter(s => !['em_aberto', 'draft', 'cancelado'].includes(s.shipment_status) && !['em_aberto', 'draft', 'cancelado'].includes(s.status))
      : [];

    const rawStoreOrders = storeOrdersRes.ok ? await storeOrdersRes.json() : [];
    const storeOrders = Array.isArray(rawStoreOrders)
      ? rawStoreOrders.filter(o => !['cancelado', 'em_aberto', 'aguardando_aprovacao_mae', 'recusado_matriz'].includes(o.status))
      : [];
    allStoreBillingOrders = storeOrders;

    let openTotal = 0;
    let paidTotal = 0;

    const flowItems = (shipments || []).map(s => {
      const val = parseFloat(s.final_freight_price) || 0;
      const pStatus = normalizeBillingPaymentStatus(s.payment_status);
      const isPaid = pStatus === 'pago';
      if (isPaid) paidTotal += val;
      else openTotal += val;
      const branchPart = s.client_branch ? `[Sede ${s.client_branch}] ` : '';
      const billPart = s.billing_cnpj ? ` • Faturar p/: ${s.billing_name || ''} (${s.billing_cnpj})` : '';
      return {
        id: s.id,
        origin: 'flow',
        code: s.code,
        created_at: s.created_at,
        info: `${branchPart}Frete Remessa — ${s.dest_city || ''}/${s.dest_state || ''}${billPart}`,
        amount: val,
        nf_url: s.nf_url || '',
        nf_number: s.nf_number || '',
        boleto_url: s.boleto_url || '',
        payment_status: pStatus,
        isPaid
      };
    });

    const storeItems = (storeOrders || []).map(o => {
      const val = parseFloat(o.total_amount) || 0;
      const pStatus = normalizeBillingPaymentStatus(o.payment_status);
      const isPaid = pStatus === 'pago';
      if (isPaid) paidTotal += val;
      else openTotal += val;
      const methodLabel = o.payment_method || '30 DIAS BOLETO';
      const branchPart = o.client_branch ? `[Sede ${o.client_branch} - ${o.client_name || ''}] ` : '';
      const billPart = o.billing_cnpj ? ` • Faturar p/: ${o.billing_name || ''} (${o.billing_cnpj})` : '';
      return {
        id: o.id,
        origin: 'store',
        code: o.code,
        created_at: o.created_at,
        info: `${branchPart}${methodLabel} (${o.delivery_type === 'flow' ? 'Envio Flow' : 'Envio Direto'})${billPart}`,
        amount: val,
        nf_url: o.nf_url || '',
        nf_number: o.nf_number || '',
        boleto_url: o.boleto_url || '',
        payment_status: pStatus,
        isPaid
      };
    });

    if (openBalEl) openBalEl.innerText = formatCurrencyBR(openTotal);
    if (paidBalEl) paidBalEl.innerText = formatCurrencyBR(paidTotal);

    const selectAllCb = document.getElementById('client-billing-select-all');
    if (selectAllCb) selectAllCb.checked = false;
    updateSelectedClientBillingCount();

    const combined = [...flowItems, ...storeItems].sort((a, b) => {
      const tA = getServerTimestamp(a.created_at) || 0;
      const tB = getServerTimestamp(b.created_at) || 0;
      return tB - tA;
    });

    window._lastClientBillingCombined = combined;
    renderClientBillingTable();
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="color: #ef4444; padding: 1.5rem;">Erro ao carregar carteira.</td></tr>`;
  }
}

function clearClientBillingFilters() {
  const dFrom = document.getElementById('filter-client-billing-date-from');
  const dTo = document.getElementById('filter-client-billing-date-to');
  const stat = document.getElementById('filter-client-billing-status');
  if (dFrom) dFrom.value = '';
  if (dTo) dTo.value = '';
  if (stat) stat.value = '';
  renderClientBillingTable();
}
window.clearClientBillingFilters = clearClientBillingFilters;

function renderClientBillingTable() {
  const tbody = document.getElementById('client-shipments-tbody');
  if (!tbody) return;

  const selectAllCb = document.getElementById('client-billing-select-all');
  if (selectAllCb) selectAllCb.checked = false;
  updateSelectedClientBillingCount();

  let combined = Array.isArray(window._lastClientBillingCombined) ? [...window._lastClientBillingCombined] : [];

  const dateFromStr = document.getElementById('filter-client-billing-date-from')?.value || '';
  const dateToStr = document.getElementById('filter-client-billing-date-to')?.value || '';
  const statusFilter = document.getElementById('filter-client-billing-status')?.value || '';

  if (dateFromStr || dateToStr) {
    const startTs = dateFromStr ? new Date(dateFromStr + 'T00:00:00-03:00').getTime() : null;
    const endTs = dateToStr ? new Date(dateToStr + 'T23:59:59-03:00').getTime() : null;
    combined = combined.filter(item => {
      if (!item.created_at) return false;
      const ts = getServerTimestamp(item.created_at);
      if (isNaN(ts)) return false;
      if (startTs !== null && ts < startTs) return false;
      if (endTs !== null && ts > endTs) return false;
      return true;
    });
  }

  if (statusFilter) {
    combined = combined.filter(item => item.payment_status === statusFilter);
  }

  if (combined.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 1.5rem; font-size: 0.76rem;">Nenhuma cobrança aprovada encontrada para os filtros selecionados.</td></tr>';
    return;
  }

  tbody.innerHTML = combined.map(item => {
    const isPaid = item.isPaid;
    const isStore = item.origin === 'store';
    const formattedDate = formatServerDate(item.created_at);
    const priceFormatted = formatCurrencyBR(item.amount);

    const originBadge = isStore
      ? `<span style="color: #59338f; font-size: 0.72rem; font-weight: 700;">Loja</span>`
      : `<span style="color: #334155; font-size: 0.72rem; font-weight: 700;">Flow</span>`;

    const codeBtn = isStore
      ? `<button type="button" onclick="openStoreOrderDetailPage(${item.id}, 'page-client-detail')" style="background: none; border: none; padding: 0; color: #59338f; font-weight: 800; font-family: monospace; font-size: 0.76rem; text-decoration: underline; cursor: pointer;">${escapeHtml(item.code)}</button>`
      : `<button type="button" onclick="openShipmentDetailModal(${item.id})" style="background: none; border: none; padding: 0; color: #4f46e5; font-weight: 700; font-family: monospace; font-size: 0.76rem; text-decoration: underline; cursor: pointer;">${escapeHtml(item.code)}</button>`;

    const reopenClick = isStore
      ? `toggleStoreOrderPaymentStatus(${item.id}, 'em_aberto')`
      : `setShipmentPaymentStatus(${item.id}, 'em_aberto')`;

    const approveClick = isStore
      ? `toggleStoreOrderPaymentStatus(${item.id}, 'pago')`
      : `setShipmentPaymentStatus(${item.id}, 'pago')`;

    const isWaitingPay = item.payment_status === 'aguardando_pagamento';

    let clientStatusBadge = '';
    if (isPaid) {
      clientStatusBadge = '<span style="color: #16a34a; font-weight: 700; font-size: 0.71rem; white-space: nowrap;">Pago</span>';
    } else if (isWaitingPay) {
      clientStatusBadge = '<span style="color: #d97706; font-weight: 700; font-size: 0.71rem; white-space: nowrap;">Aguard. Pagamento</span>';
    } else {
      clientStatusBadge = '<span style="color: #dc2626; font-weight: 700; font-size: 0.71rem; white-space: nowrap;">Em Aberto</span>';
    }

    const docsParts = [];
    if (item.boleto_url) {
      docsParts.push(`<a href="${escapeHtml(item.boleto_url)}" download target="_blank" style="color: #2563eb; font-size: 0.71rem; font-weight: 700; text-decoration: underline;">Boleto</a>`);
    }
    if (item.nf_url) {
      const nfLabel = item.nf_number ? `NF ${escapeHtml(item.nf_number)}` : 'NF';
      docsParts.push(`<a href="${escapeHtml(item.nf_url)}" download target="_blank" style="color: #15803d; font-size: 0.71rem; font-weight: 700; text-decoration: underline;">${nfLabel}</a>`);
    }
    const docsHTML = docsParts.length > 0 ? `<div style="display: flex; gap: 8px; flex-wrap: wrap;">${docsParts.join('')}</div>` : `<span style="color: #94a3b8; font-size: 0.68rem;">Pendente</span>`;

    return `
      <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s ease;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
        <td style="text-align: center; padding: 0.45rem 0.35rem;">
          <input type="checkbox" class="client-billing-item-checkbox"
                 data-id="${item.id}"
                 data-origin="${item.origin}"
                 data-code="${escapeHtml(item.code)}"
                 data-amount="${item.amount}"
                 data-nf-number="${escapeHtml(item.nf_number || '')}"
                 data-nf-url="${escapeHtml(item.nf_url || '')}"
                 data-boleto-url="${escapeHtml(item.boleto_url || '')}"
                 data-status="${item.payment_status}"
                 onchange="updateSelectedClientBillingCount()" style="cursor: pointer; width: 14px; height: 14px;">
        </td>
        <td style="font-weight: 700; font-family: monospace; padding: 0.48rem 0.65rem;">${codeBtn}</td>
        <td style="padding: 0.48rem 0.65rem;">${originBadge}</td>
        <td style="padding: 0.48rem 0.65rem; color: #64748b; font-size: 0.73rem;">${formattedDate}</td>
        <td style="padding: 0.48rem 0.65rem; color: #334155; font-weight: 600; font-size: 0.73rem;">${escapeHtml(item.info)}</td>
        <td style="padding: 0.48rem 0.65rem; font-weight: 700; color: ${isPaid ? '#16a34a' : '#dc2626'}; font-size: 0.76rem;">${priceFormatted}</td>
        <td style="padding: 0.48rem 0.65rem;">${docsHTML}</td>
        <td style="padding: 0.48rem 0.65rem;">
          ${clientStatusBadge}
        </td>
        <td style="padding: 0.48rem 0.65rem; text-align: center;">
          <div style="display: flex; justify-content: center; gap: 5px; flex-wrap: nowrap;">
            ${!isPaid && !isWaitingPay
              ? `<button type="button" class="btn btn-sm" onclick="openSingleReceiveBillingModal(${item.id}, '${item.origin}')" style="background: #2563eb; color: #ffffff; border: none; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 0.67rem; cursor: pointer;">Receber</button>`
              : ''}
            ${isWaitingPay
              ? `<button type="button" class="btn btn-sm" onclick="${approveClick}" style="background: #16a34a; color: #ffffff; border: none; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 0.67rem; cursor: pointer;">Aprovar</button>
                 <button type="button" class="btn btn-sm" onclick="openSingleReceiveBillingModal(${item.id}, '${item.origin}')" style="background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.65rem; cursor: pointer;">NF/Boleto</button>`
              : ''}
            ${isPaid
              ? `<button type="button" class="btn btn-sm" onclick="openSingleReceiveBillingModal(${item.id}, '${item.origin}')" style="background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.65rem; cursor: pointer;">NF/Boleto</button>
                 <button type="button" class="btn btn-sm" onclick="${reopenClick}" style="background: #f8fafc; color: #64748b; border: 1px solid #cbd5e1; padding: 2px 6px; border-radius: 4px; font-weight: 600; font-size: 0.65rem; cursor: pointer;">Reabrir</button>`
              : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}
window.renderClientBillingTable = renderClientBillingTable;

function toggleSelectAllClientBilling(checked) {
  const checkboxes = document.querySelectorAll('.client-billing-item-checkbox');
  checkboxes.forEach(cb => cb.checked = checked);
  updateSelectedClientBillingCount();
}
window.toggleSelectAllClientBilling = toggleSelectAllClientBilling;

function updateSelectedClientBillingCount() {
  const selected = document.querySelectorAll('.client-billing-item-checkbox:checked');
  const countEl = document.getElementById('client-billing-selected-count');
  const batchBar = document.getElementById('client-billing-batch-bar');

  if (countEl) countEl.textContent = selected.length;
  if (batchBar) {
    batchBar.style.display = selected.length > 0 ? 'inline-flex' : 'none';
  }
}
window.updateSelectedClientBillingCount = updateSelectedClientBillingCount;

async function batchSetClientPaymentStatus(targetStatus) {
  const selected = document.querySelectorAll('.client-billing-item-checkbox:checked');
  if (selected.length === 0) {
    showToast('Selecione pelo menos um lançamento para dar baixa.', 'warning');
    return;
  }

  const flowIds = [];
  const storeIds = [];
  selected.forEach(cb => {
    const id = parseInt(cb.getAttribute('data-id'), 10);
    const orig = cb.getAttribute('data-origin') || 'flow';
    if (orig === 'store') storeIds.push(id);
    else flowIds.push(id);
  });

  try {
    if (flowIds.length > 0) {
      await fetch('/api/billing/shipments/update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shipment_ids: flowIds, payment_status: targetStatus })
      });
    }
    if (storeIds.length > 0) {
      await Promise.all(storeIds.map(id =>
        fetch(`/api/store/orders/${id}/payment-status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payment_status: targetStatus })
        })
      ));
    }

    showToast('Status financeiro atualizado para os lançamentos selecionados!', 'success');

    if (activeManagingClientId) {
      await loadClientBilling(activeManagingClientId);
    }
    if (typeof loadBillingData === 'function') {
      await loadBillingData();
    }
    if (typeof loadClients === 'function') {
      await loadClients();
    }
  } catch (err) {
    showToast('Erro de conexão com o servidor: ' + err.message, 'error');
  }
}
window.batchSetClientPaymentStatus = batchSetClientPaymentStatus;

async function batchDeleteClientBillingShipments() {
  const selected = document.querySelectorAll('.client-billing-item-checkbox:checked');
  const ids = Array.from(selected).map(cb => parseInt(cb.getAttribute('data-id'), 10));

  if (ids.length === 0) {
    showToast('Selecione pelo menos um lançamento para excluir.', 'warning');
    return;
  }

  if (!confirm(`Deseja realmente excluir os ${ids.length} lançamentos deste cliente?`)) {
    return;
  }

  try {
    const res = await fetch('/api/billing/shipments/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_ids: ids })
    });

    const data = await res.json();
    if (!res.ok) {
      showToast('Erro: ' + (data.error || 'Falha ao excluir'), 'error');
      return;
    }

    showToast(data.message || 'Lançamentos excluídos com sucesso!', 'success');

    if (activeManagingClientId) {
      await loadClientBilling(activeManagingClientId);
    }
    if (typeof loadBillingData === 'function') {
      await loadBillingData();
    }
    if (typeof loadClients === 'function') {
      await loadClients();
    }
  } catch (err) {
    showToast('Erro de conexão com o servidor: ' + err.message, 'error');
  }
}
window.batchDeleteClientBillingShipments = batchDeleteClientBillingShipments;

function openNewProductForClient() {
  openProductForm(null, activeManagingClientId);
}
window.openNewProductForClient = openNewProductForClient;

async function submitEditClientInfo(event) {
  event.preventDefault();
  const id = document.getElementById('edit-client-id').value;
  const name = document.getElementById('edit-client-name').value.trim();
  const email = document.getElementById('edit-client-email').value.trim();
  const cnpj = document.getElementById('edit-client-cnpj').value.trim();
  const phone = document.getElementById('edit-client-phone').value.trim();
  const password = document.getElementById('edit-client-password').value;
  const editFinChk = document.getElementById('edit-client-can-access-finance');
  const can_access_finance = editFinChk ? (editFinChk.checked ? 1 : 0) : 1;

  if (password && password.trim().length > 0 && password.trim().length < 6) {
    showToast('A nova senha deve possuir no mínimo 6 caracteres.', 'error');
    alert('A nova senha deve possuir no mínimo 6 caracteres.');
    return;
  }

  try {
    const res = await fetch(`/api/clients/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        name, 
        email, 
        cnpj, 
        cnpj_cpf: cnpj, 
        phone, 
        can_access_finance,
        password: password ? password.trim() : undefined 
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar cliente.');

    const passInput = document.getElementById('edit-client-password');
    if (passInput) passInput.value = '';

    const msg = (password && password.trim().length > 0)
      ? 'Dados cadastrais e nova senha do cliente atualizados com sucesso!'
      : 'Dados do cliente atualizados com sucesso!';

    showToast(msg, 'success');
    alert(msg);
    loadClients();
  } catch (err) {
    console.error('Erro ao atualizar cliente:', err);
    showToast(err.message, 'error');
    alert(err.message);
  }
}

// =========================================================================
// USUÁRIOS ADMINISTRADORES ADICIONAIS DA CONTA MÃE
// =========================================================================
let currentMotherAccountUsers = [];

async function loadMotherAccountUsers(clientId) {
  const section = document.getElementById('client-mother-users-section');
  const tbody = document.getElementById('admin-mother-users-tbody');
  if (!section || !tbody) return;

  tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 1.25rem;">Carregando usuários adicionais...</td></tr>';

  try {
    const res = await fetch(`/api/clients/${clientId}/users`);
    const data = await res.json().catch(() => null);

    if (!res.ok || !data) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: #ef4444; padding: 1rem;">${escapeHtml((data && data.error) || 'Erro ao carregar usuários adicionais.')}</td></tr>`;
      return;
    }

    if (data.is_mother === false) {
      section.style.display = 'none';
      currentMotherAccountUsers = [];
      return;
    }

    section.style.display = 'block';
    const users = Array.isArray(data.users) ? data.users : [];
    currentMotherAccountUsers = users;

    if (users.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align: center; color: var(--text-muted); padding: 1.4rem;">
            Nenhum usuário administrador adicional cadastrado para esta Conta Mãe.<br>
            <small>Clique em <strong>"+ Adicionar Usuário Admin"</strong> para liberar novos logins com as mesmas permissões.</small>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = users.map(u => {
      const isActive = u.status !== 'inactive';
      const statusBadge = isActive
        ? '<span class="badge badge-success">Ativo</span>'
        : '<span class="badge" style="background: #fef2f2; color: #dc2626; border: 1px solid #fecaca;">Inativo</span>';

      return `
        <tr>
          <td style="font-weight: 700;">${escapeHtml(u.name)}</td>
          <td style="font-size: 0.84rem;">${escapeHtml(u.email)}</td>
          <td style="font-size: 0.84rem;">${escapeHtml(u.phone || '-')}</td>
          <td>${statusBadge}</td>
          <td style="text-align: right; white-space: nowrap;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="openMotherUserModal(${u.id})" style="padding: 0.3rem 0.65rem; font-size: 0.78rem;">
              Editar
            </button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="deleteMotherAccountUser(${u.id}, '${escapeHtml(u.name).replace(/'/g, "\\'")}')" style="padding: 0.3rem 0.55rem; font-size: 0.78rem; color: #ef4444; margin-left: 0.25rem;">
              Excluir
            </button>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Erro ao carregar usuários adicionais da conta mãe:', err);
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #ef4444; padding: 1rem;">Erro de conexão ao carregar usuários adicionais.</td></tr>';
  }
}
window.loadMotherAccountUsers = loadMotherAccountUsers;

function openMotherUserModal(userId = null) {
  if (!activeManagingClientId) return;

  const form = document.getElementById('form-mother-user');
  if (form) form.reset();

  const idInput = document.getElementById('mother-user-id');
  const titleEl = document.getElementById('modal-mother-user-title');
  const nameInput = document.getElementById('mother-user-name');
  const emailInput = document.getElementById('mother-user-email');
  const phoneInput = document.getElementById('mother-user-phone');
  const statusInput = document.getElementById('mother-user-status');
  const passInput = document.getElementById('mother-user-password');
  const passLabel = document.getElementById('mother-user-password-label');
  const passHint = document.getElementById('mother-user-password-hint');

  if (passInput) passInput.type = 'password';

  if (userId) {
    const user = currentMotherAccountUsers.find(u => Number(u.id) === Number(userId));
    if (!user) {
      showToast('Usuário não encontrado na lista.', 'error');
      return;
    }
    if (idInput) idInput.value = user.id;
    if (titleEl) titleEl.innerText = 'Editar Usuário Admin (Conta Mãe)';
    if (nameInput) nameInput.value = user.name || '';
    if (emailInput) emailInput.value = user.email || '';
    if (phoneInput) phoneInput.value = user.phone || '';
    if (statusInput) statusInput.value = user.status === 'inactive' ? 'inactive' : 'active';
    if (passInput) {
      passInput.value = '';
      passInput.required = false;
      passInput.placeholder = 'Deixe em branco para manter a senha atual';
    }
    if (passLabel) passLabel.innerHTML = 'Nova Senha de Acesso (opcional)';
    if (passHint) passHint.innerText = 'Preencha somente se desejar redefinir a senha deste usuário (mín. 6 caracteres).';
  } else {
    if (idInput) idInput.value = '';
    if (titleEl) titleEl.innerText = 'Novo Usuário Admin (Conta Mãe)';
    if (statusInput) statusInput.value = 'active';
    if (passInput) {
      passInput.value = '';
      passInput.required = true;
      passInput.placeholder = 'Mínimo de 6 caracteres';
    }
    if (passLabel) passLabel.innerHTML = 'Senha de Acesso <span style="color: #ef4444;">*</span>';
    if (passHint) passHint.innerText = 'Defina uma senha com no mínimo 6 caracteres.';
  }

  openModal('modal-mother-user');
}
window.openMotherUserModal = openMotherUserModal;

async function submitMotherUserForm(event) {
  event.preventDefault();
  if (!activeManagingClientId) return;

  const userId = document.getElementById('mother-user-id')?.value?.trim();
  const name = document.getElementById('mother-user-name')?.value?.trim();
  const email = document.getElementById('mother-user-email')?.value?.trim();
  const phone = document.getElementById('mother-user-phone')?.value?.trim();
  const status = document.getElementById('mother-user-status')?.value || 'active';
  const password = document.getElementById('mother-user-password')?.value || '';
  const btn = document.getElementById('btn-submit-mother-user');

  if (!name || !email) {
    showToast('Informe o nome e o e-mail de login.', 'error');
    return;
  }

  if (!userId && password.trim().length < 6) {
    showToast('A senha deve possuir no mínimo 6 caracteres.', 'error');
    return;
  }

  if (userId && password.trim().length > 0 && password.trim().length < 6) {
    showToast('A nova senha deve possuir no mínimo 6 caracteres.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Salvando...';
  }

  try {
    const url = userId
      ? `/api/clients/${activeManagingClientId}/users/${userId}`
      : `/api/clients/${activeManagingClientId}/users`;
    const method = userId ? 'PUT' : 'POST';

    const payload = { name, email, phone, status };
    if (password.trim().length > 0) {
      payload.password = password.trim();
    }

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao salvar usuário administrador.');
    }

    showToast(data.message || 'Usuário administrador salvo com sucesso!', 'success');
    closeModal('modal-mother-user');
    await loadMotherAccountUsers(activeManagingClientId);
    if (typeof loadClients === 'function') {
      loadClients();
    }
  } catch (err) {
    console.error('Erro ao salvar usuário admin da conta mãe:', err);
    showToast(err.message, 'error');
    alert(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Salvar Usuário';
    }
  }
}
window.submitMotherUserForm = submitMotherUserForm;

async function deleteMotherAccountUser(userId, userName) {
  if (!activeManagingClientId || !userId) return;
  const confirmed = confirm(`Deseja realmente remover o acesso adicional "${userName}" desta Conta Mãe?`);
  if (!confirmed) return;

  try {
    const res = await fetch(`/api/clients/${activeManagingClientId}/users/${userId}`, {
      method: 'DELETE'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao remover usuário.');
    }
    showToast(data.message || 'Usuário removido com sucesso.', 'success');
    await loadMotherAccountUsers(activeManagingClientId);
    if (typeof loadClients === 'function') {
      loadClients();
    }
  } catch (err) {
    console.error('Erro ao remover usuário admin da conta mãe:', err);
    showToast(err.message, 'error');
    alert(err.message);
  }
}
window.deleteMotherAccountUser = deleteMotherAccountUser;
window.submitEditClientInfo = submitEditClientInfo;

async function deleteClientAccount(clientId, clientName) {
  if (!confirm(`Tem certeza que deseja excluir o cliente "${clientName}"?\n\nEsta ação é irreversível e excluirá definitivamente:\n- Todos os produtos vinculados a este cliente\n- Todas as remessas e pacotes deste cliente\n- Todos os endereços e faturas da carteira`)) {
    return;
  }

  try {
    const res = await fetch(`/api/clients/${clientId}`, {
      method: 'DELETE'
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao excluir cliente.');
    }

    showToast(data.message || 'Cliente e produtos excluídos com sucesso.');

    // Recarregar listas do sistema
    if (typeof loadClients === 'function') await loadClients();
    if (typeof loadProducts === 'function') await loadProducts();
    if (typeof loadShipments === 'function') await loadShipments();

    // Se estiver na tela de detalhes deste cliente, volta para a listagem de clientes
    const activePage = document.querySelector('.tab-page:not(.hidden)');
    if (activePage && activePage.id === 'page-client-detail') {
      switchTab('tab-clients');
    }
  } catch (err) {
    alert(err.message);
  }
}
window.deleteClientAccount = deleteClientAccount;

function deleteCurrentManagedClient() {
  if (!activeManagingClientId) return;
  const nameInput = document.getElementById('edit-client-name');
  const clientName = (nameInput && nameInput.value) ? nameInput.value.trim() : 'este cliente';
  deleteClientAccount(activeManagingClientId, clientName);
}
window.deleteCurrentManagedClient = deleteCurrentManagedClient;

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
    btn.title = "Ocultar senha";
  } else {
    input.type = 'password';
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
    btn.title = "Mostrar senha";
  }
}
window.togglePasswordVisibility = togglePasswordVisibility;

/* ==========================================================================
   CATEGORIAS MÃE DO MENU LATERAL (FLOW & LOJA VIRTUAL)
   ========================================================================== */
function toggleMenuCategory(groupId) {
  const group = document.getElementById(groupId);
  if (!group) return;
  group.classList.toggle('collapsed');
}
window.toggleMenuCategory = toggleMenuCategory;

/* ==========================================================================
   MÓDULO LOJA VIRTUAL B2B (ADMIN & CLIENTE - SEM POPUPS / MODAIS)
   ========================================================================== */

let storeProductFormReturnTab = 'tab-admin-store-settings';
let currentStoreProductGallery = [];
let currentClientStoreConfig = null;
let allStoreCatalogProducts = [];
let selectedTierByProduct = {}; // { [productId]: 20 | 50 | 100 | 200 | 500 | 1000 }
let storeCartState = { items: [], subtotal: 0, total_pieces: 0, payment_methods: ['30 DIAS BOLETO'] };
let selectedStoreDeliveryType = 'flow'; // 'flow' ou 'normal'
let selectedStorePaymentMethod = '30 DIAS BOLETO';
let selectedStoreFreightQuote = null;
let allAdminStoreOrders = [];
let allStoreBillingOrders = [];
let allAdminStoreProducts = [];

function formatCurrencyBR(val) {
  const num = parseFloat(val) || 0;
  return `R$ ${num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// --------------------------------------------------------------------------
// 1. GESTÃO DA LOJA DO CLIENTE (DENTRO DE GERENCIAR CLIENTE - ADMIN)
// --------------------------------------------------------------------------

async function loadClientStoreAdmin(clientId) {
  if (!clientId) return;
  const badgeEl = document.getElementById('client-store-badge');
  const btnToggle = document.getElementById('btn-toggle-client-store');
  const titleEl = document.getElementById('client-store-status-title');
  const tbody = document.getElementById('client-store-products-tbody');

  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 1.5rem;">Carregando catálogo da loja...</td></tr>';
  }

  try {
    const [cfgRes, prodRes] = await Promise.all([
      fetch(`/api/store/client-config/${clientId}`),
      fetch(`/api/store/products?client_id=${clientId}`)
    ]);

    const cfg = await cfgRes.json();
    const prods = await prodRes.json();
    currentClientStoreConfig = cfg;

    if (titleEl && cfg.client_name) {
      titleEl.textContent = `Loja Corporativa — ${cfg.client_name}`;
    }

    if (badgeEl) {
      if (cfg.is_enabled) {
        badgeEl.className = 'badge badge-success';
        badgeEl.textContent = 'Loja Ativa';
      } else {
        badgeEl.className = 'badge badge-secondary';
        badgeEl.textContent = cfg.has_store ? 'Loja Inativa' : 'Não Ativada';
      }
    }

    if (btnToggle) {
      btnToggle.textContent = cfg.is_enabled ? 'Desativar Loja deste Cliente' : 'Criar / Ativar Loja para este Cliente';
    }

    renderClientPaymentMethodsTags();

    if (tbody) {
      if (!prods || prods.length === 0) {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align: center; color: var(--text-muted); padding: 2rem;">Nenhum produto cadastrado na loja deste cliente. Clique em "Cadastrar Produto na Loja" acima para adicionar.</td></tr>';
      } else {
        tbody.innerHTML = prods.map(p => {
          const img = (p.images && p.images[0]) || p.image_url || '/images/logow2.png';
          return `
            <tr>
              <td>
                <img src="${escapeHtml(img)}" alt="${escapeHtml(p.name)}" style="width: 42px; height: 42px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color);">
              </td>
              <td style="font-weight: 700; font-family: monospace;">${escapeHtml(p.code)}</td>
              <td>
                <div style="font-weight: 700; color: var(--text-primary);">${escapeHtml(p.name)}</div>
                <div style="font-size: 0.78rem; color: var(--text-muted); max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(p.description || '')}</div>
              </td>
              <td><span class="badge badge-secondary" style="font-size: 0.76rem;">${p.production_days || 7} dias</span></td>
              <td>${formatCurrencyBR(p.price_20)}</td>
              <td>${formatCurrencyBR(p.price_50)}</td>
              <td>${formatCurrencyBR(p.price_100)}</td>
              <td>${formatCurrencyBR(p.price_200)}</td>
              <td>${formatCurrencyBR(p.price_500)}</td>
              <td>${formatCurrencyBR(p.price_1000)}</td>
              <td>
                <div style="display: flex; gap: 0.4rem;">
                  <button type="button" class="btn btn-secondary btn-sm" onclick="openEditStoreProduct(${p.id}, 'page-client-detail')">Editar</button>
                  <button type="button" class="btn btn-secondary btn-sm" style="color: #ef4444; border-color: #fecaca;" onclick="deleteStoreProduct(${p.id}, ${clientId})">Excluir</button>
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }
    }
  } catch (err) {
    console.error('Erro ao carregar loja do cliente:', err);
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="11" style="color: #ef4444; text-align: center; padding: 1.5rem;">Erro ao carregar produtos da loja.</td></tr>';
    }
  }
}
window.loadClientStoreAdmin = loadClientStoreAdmin;

async function toggleClientStoreStatus() {
  if (!activeManagingClientId) return;
  const nextState = !(currentClientStoreConfig && currentClientStoreConfig.is_enabled);

  try {
    const res = await fetch(`/api/store/client-config/${activeManagingClientId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        is_enabled: nextState ? 1 : 0,
        store_title: currentClientStoreConfig ? currentClientStoreConfig.store_title : ''
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar status da loja.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    await loadClientStoreAdmin(activeManagingClientId);
  } catch (err) {
    alert(err.message);
  }
}
window.toggleClientStoreStatus = toggleClientStoreStatus;

function renderClientPaymentMethodsTags() {
  const container = document.getElementById('client-store-payment-methods-tags');
  if (!container) return;

  const methods = (currentClientStoreConfig && Array.isArray(currentClientStoreConfig.payment_methods) && currentClientStoreConfig.payment_methods.length > 0)
    ? currentClientStoreConfig.payment_methods
    : ['30 DIAS BOLETO'];

  container.innerHTML = methods.map((m, idx) => `
    <span style="display: inline-flex; align-items: center; gap: 0.45rem; background: #f5f3ff; border: 1px solid #ddd6fe; color: #59338f; font-size: 0.8rem; font-weight: 700; padding: 0.35rem 0.7rem; border-radius: 6px;">
      <span>${escapeHtml(m)}</span>
      <button type="button" onclick="removeClientPaymentMethod(${idx})" title="Remover esta opção de pagamento" style="background: none; border: none; color: #59338f; cursor: pointer; font-size: 1rem; line-height: 1; padding: 0 2px; opacity: 0.75;">&times;</button>
    </span>
  `).join('');
}

async function saveClientPaymentMethodsConfig(updatedMethods) {
  if (!activeManagingClientId) return;
  try {
    const res = await fetch(`/api/store/client-config/${activeManagingClientId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        is_enabled: currentClientStoreConfig && currentClientStoreConfig.is_enabled ? 1 : 0,
        store_title: currentClientStoreConfig ? currentClientStoreConfig.store_title : '',
        payment_methods: updatedMethods
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar meios de pagamento.');

    if (currentClientStoreConfig) {
      currentClientStoreConfig.payment_methods = data.payment_methods || updatedMethods;
    }
    renderClientPaymentMethodsTags();
    if (typeof showToast === 'function') showToast('Meios de pagamento do cliente atualizados!', 'success');
  } catch (err) {
    alert(err.message);
  }
}

async function addClientPaymentMethod(presetVal) {
  if (!activeManagingClientId) return;
  const input = document.getElementById('input-new-client-payment-method');
  const rawVal = presetVal ? String(presetVal) : (input ? input.value : '');
  const cleanVal = rawVal.trim().toUpperCase();
  if (!cleanVal) return;

  const currentList = (currentClientStoreConfig && Array.isArray(currentClientStoreConfig.payment_methods))
    ? [...currentClientStoreConfig.payment_methods]
    : ['30 DIAS BOLETO'];

  if (!currentList.includes(cleanVal)) {
    currentList.push(cleanVal);
  }
  if (!presetVal && input) {
    input.value = '';
  }

  await saveClientPaymentMethodsConfig(currentList);
}
window.addClientPaymentMethod = addClientPaymentMethod;

async function removeClientPaymentMethod(idx) {
  if (!activeManagingClientId) return;
  const currentList = (currentClientStoreConfig && Array.isArray(currentClientStoreConfig.payment_methods))
    ? [...currentClientStoreConfig.payment_methods]
    : ['30 DIAS BOLETO'];

  if (currentList.length <= 1) {
    alert('O cliente precisa ter pelo menos 1 condição de faturamento cadastrada.');
    return;
  }

  currentList.splice(idx, 1);
  await saveClientPaymentMethodsConfig(currentList);
}
window.removeClientPaymentMethod = removeClientPaymentMethod;

// --------------------------------------------------------------------------
// 2. FORMULÁRIO DEDICADO DE PRODUTO DA LOJA (SEM POPUP)
// --------------------------------------------------------------------------

async function populateStoreProductClientSelect(selectedClientId) {
  const select = document.getElementById('store-prod-client-select');
  if (!select) return;

  try {
    const res = await fetch('/api/clients');
    const clients = await res.json();
    const clientList = Array.isArray(clients) ? clients.filter(c => c.role === 'client') : [];

    select.innerHTML = '<option value="">Selecione o cliente...</option>' +
      clientList.map(c => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.email)})</option>`).join('');

    if (selectedClientId) {
      select.value = String(selectedClientId);
    }
  } catch (e) {
    console.error('Erro ao popular clientes da loja:', e);
  }
}

function openNewStoreProductForClient() {
  openStoreProductForm(null, activeManagingClientId, 'page-client-detail');
}
window.openNewStoreProductForClient = openNewStoreProductForClient;

function openNewStoreProductGlobal(preselectedClientId) {
  openStoreProductForm(null, preselectedClientId || null, 'tab-admin-store-settings');
}
window.openNewStoreProductGlobal = openNewStoreProductGlobal;

async function openStoreProductForm(productData, targetClientId, returnTab) {
  storeProductFormReturnTab = returnTab || 'tab-admin-store-settings';
  const backLabel = document.getElementById('store-product-form-back-label');
  if (backLabel) {
    backLabel.textContent = storeProductFormReturnTab === 'page-client-detail'
      ? 'Voltar para Gerenciar Cliente'
      : 'Voltar para Loja & Configurações';
  }

  const form = document.getElementById('form-store-product');
  if (form) form.reset();

  await populateStoreProductClientSelect(targetClientId || (productData ? productData.client_id : null));

  const titleEl = document.getElementById('store-product-form-title');
  if (productData) {
    if (titleEl) titleEl.textContent = `Editar Produto da Loja: ${productData.name}`;
    document.getElementById('store-prod-id').value = productData.id;
    document.getElementById('store-prod-client-select').value = String(productData.client_id || '');
    document.getElementById('store-prod-code').value = productData.code || '';
    document.getElementById('store-prod-name').value = productData.name || '';
    if (document.getElementById('store-prod-production-days')) {
      document.getElementById('store-prod-production-days').value = productData.production_days || 7;
    }
    document.getElementById('store-prod-description').value = productData.description || '';
    document.getElementById('store-price-20').value = productData.price_20 || 0;
    document.getElementById('store-price-50').value = productData.price_50 || 0;
    document.getElementById('store-price-100').value = productData.price_100 || 0;
    document.getElementById('store-price-200').value = productData.price_200 || 0;
    document.getElementById('store-price-500').value = productData.price_500 || 0;
    document.getElementById('store-price-1000').value = productData.price_1000 || 0;

    document.getElementById('store-unit-weight').value = productData.unit_weight || 0.3;
    document.getElementById('store-max-qty-box').value = productData.max_qty_per_box || 20;
    document.getElementById('store-box-height').value = productData.box_height || 30;
    document.getElementById('store-box-width').value = productData.box_width || 40;
    document.getElementById('store-box-length').value = productData.box_length || 40;

    currentStoreProductGallery = Array.isArray(productData.images) && productData.images.length > 0
      ? [...productData.images]
      : (productData.image_url ? [productData.image_url] : []);
  } else {
    if (titleEl) titleEl.textContent = 'Cadastrar Produto na Loja do Cliente';
    document.getElementById('store-prod-id').value = '';
    document.getElementById('store-prod-code').value = 'LJ-' + Math.floor(1000 + Math.random() * 9000);
    if (document.getElementById('store-prod-production-days')) {
      document.getElementById('store-prod-production-days').value = 7;
    }
    currentStoreProductGallery = [];
  }

  renderStoreProductGalleryPreview();
  updateStoreTierPreview();
  switchTab('page-store-product-form');
}
window.openStoreProductForm = openStoreProductForm;

async function openEditStoreProduct(productId, returnTab) {
  try {
    const res = await fetch('/api/store/products');
    const prods = await res.json();
    const found = (prods || []).find(p => p.id === productId);
    if (!found) {
      alert('Produto não encontrado.');
      return;
    }
    openStoreProductForm(found, found.client_id, returnTab || 'tab-admin-store-settings');
  } catch (err) {
    alert('Erro ao carregar dados do produto.');
  }
}
window.openEditStoreProduct = openEditStoreProduct;

function closeStoreProductForm() {
  switchTab(storeProductFormReturnTab || 'tab-admin-store-settings');
  if (storeProductFormReturnTab === 'page-client-detail' && activeManagingClientId) {
    switchClientDetailTab('store');
    loadClientStoreAdmin(activeManagingClientId);
  }
}
window.closeStoreProductForm = closeStoreProductForm;

function updateStoreTierPreview() {
  const tiers = [20, 50, 100, 200, 500, 1000];
  tiers.forEach(t => {
    const input = document.getElementById(`store-price-${t}`);
    const preview = document.getElementById(`store-total-preview-${t}`);
    if (input && preview) {
      const unitVal = parseFloat(input.value) || 0;
      const totalVal = unitVal * t;
      preview.textContent = `Lote: ${formatCurrencyBR(totalVal)}`;
    }
  });
}
window.updateStoreTierPreview = updateStoreTierPreview;

function renderStoreProductGalleryPreview() {
  const container = document.getElementById('store-prod-gallery-preview');
  if (!container) return;

  if (!currentStoreProductGallery || currentStoreProductGallery.length === 0) {
    container.innerHTML = '<span style="font-size: 0.82rem; color: var(--text-muted);">Nenhuma foto adicionada ainda.</span>';
    return;
  }

  container.innerHTML = currentStoreProductGallery.map((url, idx) => `
    <div style="position: relative; width: 76px; height: 76px; border-radius: 8px; border: 1px solid var(--border-color); overflow: hidden; background: #fff;">
      <img src="${escapeHtml(url)}" alt="Foto ${idx + 1}" style="width: 100%; height: 100%; object-fit: cover;">
      <button type="button" onclick="removeStoreProductGalleryImage(${idx})" title="Remover foto" style="position: absolute; top: 3px; right: 3px; width: 20px; height: 20px; border-radius: 50%; background: rgba(15,23,42,0.75); color: #fff; border: none; font-size: 12px; line-height: 1; cursor: pointer;">&times;</button>
    </div>
  `).join('');
}

function removeStoreProductGalleryImage(idx) {
  currentStoreProductGallery.splice(idx, 1);
  renderStoreProductGalleryPreview();
}
window.removeStoreProductGalleryImage = removeStoreProductGalleryImage;

function addStoreImageUrlManual() {
  const input = document.getElementById('store-prod-image-url');
  if (!input || !input.value.trim()) return;
  currentStoreProductGallery.push(input.value.trim());
  input.value = '';
  renderStoreProductGalleryPreview();
}
window.addStoreImageUrlManual = addStoreImageUrlManual;

async function uploadStoreProductImages(fileInput) {
  if (!fileInput.files || fileInput.files.length === 0) return;
  const formData = new FormData();
  Array.from(fileInput.files).forEach(f => formData.append('images', f));

  try {
    const res = await fetch('/api/store/upload', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro no upload das fotos.');

    if (Array.isArray(data.urls)) {
      currentStoreProductGallery.push(...data.urls);
    } else if (data.imageUrl) {
      currentStoreProductGallery.push(data.imageUrl);
    }
    fileInput.value = '';
    renderStoreProductGalleryPreview();
    if (typeof showToast === 'function') showToast('Fotos enviadas com sucesso!', 'success');
  } catch (err) {
    alert(err.message);
  }
}
window.uploadStoreProductImages = uploadStoreProductImages;

async function submitStoreProductForm(event) {
  event.preventDefault();

  const prodId = document.getElementById('store-prod-id').value;
  const clientId = document.getElementById('store-prod-client-select').value;
  const code = document.getElementById('store-prod-code').value.trim();
  const name = document.getElementById('store-prod-name').value.trim();
  const description = document.getElementById('store-prod-description').value.trim();

  const manualUrlInput = document.getElementById('store-prod-image-url');
  if (manualUrlInput && manualUrlInput.value.trim()) {
    currentStoreProductGallery.push(manualUrlInput.value.trim());
    manualUrlInput.value = '';
  }

  const payload = {
    client_id: parseInt(clientId, 10),
    code,
    name,
    description,
    image_url: currentStoreProductGallery[0] || '',
    images: currentStoreProductGallery,
    price_20: parseFloat(document.getElementById('store-price-20').value) || 0,
    price_50: parseFloat(document.getElementById('store-price-50').value) || 0,
    price_100: parseFloat(document.getElementById('store-price-100').value) || 0,
    price_200: parseFloat(document.getElementById('store-price-200').value) || 0,
    price_500: parseFloat(document.getElementById('store-price-500').value) || 0,
    price_1000: parseFloat(document.getElementById('store-price-1000').value) || 0,
    unit_weight: parseFloat(document.getElementById('store-unit-weight').value) || 0.3,
    max_qty_per_box: parseInt(document.getElementById('store-max-qty-box').value, 10) || 20,
    box_height: parseFloat(document.getElementById('store-box-height').value) || 30,
    box_width: parseFloat(document.getElementById('store-box-width').value) || 40,
    box_length: parseFloat(document.getElementById('store-box-length').value) || 40,
    production_days: parseInt(document.getElementById('store-prod-production-days')?.value, 10) || 7
  };

  try {
    const url = prodId ? `/api/store/products/${prodId}` : '/api/store/products';
    const method = prodId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar produto da loja.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    closeStoreProductForm();
  } catch (err) {
    alert(err.message);
  }
}
window.submitStoreProductForm = submitStoreProductForm;

async function deleteStoreProduct(prodId, clientId) {
  if (!confirm('Deseja realmente remover este produto da loja?')) return;
  try {
    const res = await fetch(`/api/store/products/${prodId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao remover produto.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    if (clientId && activeManagingClientId === clientId) {
      loadClientStoreAdmin(clientId);
    }
    loadAdminAllStoreProducts();
    loadAdminStoreOverview();
  } catch (err) {
    alert(err.message);
  }
}
window.deleteStoreProduct = deleteStoreProduct;

// --------------------------------------------------------------------------
// 3. VITRINE DA LOJA VIRTUAL & PÁGINA DE DETALHES (VISÃO CLIENTE)
// --------------------------------------------------------------------------

async function loadStoreCatalog() {
  const grid = document.getElementById('store-catalog-grid');
  if (!grid) return;

  grid.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 3rem; color: var(--text-muted);">Carregando produtos da sua loja...</div>';

  try {
    const res = await fetch('/api/store/products');
    const prods = await res.json();
    allStoreCatalogProducts = Array.isArray(prods) ? prods : [];

    allStoreCatalogProducts.forEach(p => {
      if (!selectedTierByProduct[p.id]) {
        selectedTierByProduct[p.id] = 20;
      }
    });

    renderStoreCatalogGrid(allStoreCatalogProducts);
  } catch (err) {
    grid.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 3rem; color: #ef4444;">Erro ao carregar vitrine da loja.</div>';
  }
}
window.loadStoreCatalog = loadStoreCatalog;

function filterStoreCatalog() {
  const q = (document.getElementById('search-store-catalog')?.value || '').toLowerCase().trim();
  if (!q) {
    renderStoreCatalogGrid(allStoreCatalogProducts);
    return;
  }
  const filtered = allStoreCatalogProducts.filter(p =>
    (p.name && p.name.toLowerCase().includes(q)) ||
    (p.code && p.code.toLowerCase().includes(q)) ||
    (p.description && p.description.toLowerCase().includes(q))
  );
  renderStoreCatalogGrid(filtered);
}
window.filterStoreCatalog = filterStoreCatalog;

function getStoreTierPriceJS(product, qtyInput) {
  const qty = parseInt(qtyInput, 10) || 1;
  const p20 = parseFloat(product.price_20) || 0;
  const p50 = parseFloat(product.price_50) || p20;
  const p100 = parseFloat(product.price_100) || p50;
  const p200 = parseFloat(product.price_200) || p100;
  const p500 = parseFloat(product.price_500) || p200;
  const p1000 = parseFloat(product.price_1000) || p500;

  if (qty >= 1000) return p1000;
  if (qty >= 500) return p500;
  if (qty >= 200) return p200;
  if (qty >= 100) return p100;
  if (qty >= 50) return p50;
  return p20;
}

function renderStoreCatalogGrid(products) {
  const grid = document.getElementById('store-catalog-grid');
  if (!grid) return;

  if (!products || products.length === 0) {
    grid.innerHTML = `
      <div class="card" style="grid-column: 1 / -1; text-align: center; padding: 3rem;">
        <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 0.5rem;">Nenhum produto disponível na sua Loja Virtual no momento</h3>
        <p style="color: var(--text-muted); font-size: 0.88rem;">Assim que os layouts dos seus novos produtos forem aprovados, eles aparecerão aqui prontos para pedido.</p>
      </div>
    `;
    return;
  }

  const tiers = [20, 50, 100, 200, 500, 1000];

  grid.innerHTML = products.map(p => {
    const activeTier = selectedTierByProduct[p.id] || 20;
    const unitPrice = getStoreTierPriceJS(p, activeTier);
    const totalLot = unitPrice * activeTier;
    const mainImg = (p.images && p.images[0]) || p.image_url || '/images/logow2.png';

    const pillsHtml = tiers.map(t => {
      const tPrice = getStoreTierPriceJS(p, t);
      const isSelected = t === activeTier;
      return `
        <button type="button" class="store-tier-pill ${isSelected ? 'active' : ''}" onclick="selectCatalogProductTier(${p.id}, ${t})">
          <span>${t} pçs</span>
          <small>${formatCurrencyBR(tPrice)}/un</small>
        </button>
      `;
    }).join('');

    return `
      <div class="card" style="display: flex; flex-direction: column; justify-content: space-between; padding: 1.25rem; border: 1px solid var(--border-color); border-radius: var(--radius-md);">
        <div>
          <div onclick="openStoreProductDetailPage(${p.id})" style="cursor: pointer; height: 190px; background: #f8fafc; border-radius: 8px; border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: center; overflow: hidden; margin-bottom: 1rem;">
            <img src="${escapeHtml(mainImg)}" alt="${escapeHtml(p.name)}" style="max-width: 100%; max-height: 100%; object-fit: contain;">
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
            <span style="font-size: 0.75rem; font-family: monospace; color: var(--text-muted); font-weight: 700;">${escapeHtml(p.code)}</span>
            <button type="button" onclick="openStoreProductDetailPage(${p.id})" style="background: none; border: none; color: var(--primary); font-size: 0.78rem; font-weight: 700; cursor: pointer; text-decoration: underline;">Ver detalhes e fotos</button>
          </div>

          <h3 onclick="openStoreProductDetailPage(${p.id})" style="font-size: 1.05rem; font-weight: 800; color: var(--text-primary); margin-bottom: 0.35rem; cursor: pointer;">${escapeHtml(p.name)}</h3>
          <div style="margin-bottom: 0.45rem;">
            <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 0.74rem; font-weight: 700; color: #59338f; background: #f5f3ff; border: 1px solid #ddd6fe; padding: 2px 8px; border-radius: 6px;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span>Prazo de produção: ${p.production_days || 7} dias</span>
            </span>
          </div>
          <p style="font-size: 0.83rem; color: var(--text-secondary); line-height: 1.5; margin-bottom: 0.75rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
            ${escapeHtml(p.description || 'Produto personalizado com layout aprovado.')}
          </p>

          <div style="font-size: 0.76rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Selecione a Quantidade:</div>
          <div class="store-tier-pills">
            ${pillsHtml}
          </div>
        </div>

        <div style="border-top: 1px solid var(--border-color); padding-top: 0.85rem; margin-top: 0.5rem;">
          <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0.75rem;">
            <div>
              <span style="font-size: 0.78rem; color: var(--text-muted); display: block;">Valor Unitário (${activeTier} pçs)</span>
              <strong style="font-size: 1rem; color: var(--text-primary);">${formatCurrencyBR(unitPrice)}</strong>
            </div>
            <div style="text-align: right;">
              <span style="font-size: 0.78rem; color: var(--text-muted); display: block;">Total do Lote</span>
              <strong style="font-size: 1.15rem; color: var(--primary); font-weight: 800;">${formatCurrencyBR(totalLot)}</strong>
            </div>
          </div>

          <button type="button" class="btn btn-primary" onclick="addStoreProductToCart(${p.id})" style="width: 100%; font-weight: 700; padding: 0.65rem;">
            Adicionar ao Carrinho (${activeTier} pçs)
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function selectCatalogProductTier(productId, tier) {
  selectedTierByProduct[productId] = tier;
  filterStoreCatalog();
}
window.selectCatalogProductTier = selectCatalogProductTier;

function openStoreProductDetailPage(productId) {
  const product = allStoreCatalogProducts.find(p => p.id === productId);
  if (!product) return;

  const activeTier = selectedTierByProduct[product.id] || 20;
  const unitPrice = getStoreTierPriceJS(product, activeTier);
  const totalLot = unitPrice * activeTier;
  const images = (product.images && product.images.length > 0) ? product.images : (product.image_url ? [product.image_url] : ['/images/logow2.png']);
  const tiers = [20, 50, 100, 200, 500, 1000];

  const container = document.getElementById('store-product-detail-container');
  if (!container) return;

  container.innerHTML = `
    <div style="display: grid; grid-template-columns: minmax(280px, 420px) 1fr; gap: 2rem; align-items: start;">
      <div>
        <div style="height: 340px; background: #f8fafc; border: 1px solid var(--border-color); border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; margin-bottom: 0.85rem;">
          <img id="store-detail-main-img" src="${escapeHtml(images[0])}" alt="${escapeHtml(product.name)}" style="max-width: 100%; max-height: 100%; object-fit: contain;">
        </div>
        <div style="display: flex; gap: 0.6rem; flex-wrap: wrap;">
          ${images.map((imgUrl) => `
            <div onclick="document.getElementById('store-detail-main-img').src='${escapeHtml(imgUrl)}'" style="width: 64px; height: 64px; border: 1px solid var(--border-color); border-radius: 8px; overflow: hidden; cursor: pointer; background: #fff;">
              <img src="${escapeHtml(imgUrl)}" style="width: 100%; height: 100%; object-fit: cover;">
            </div>
          `).join('')}
        </div>
      </div>

      <div>
        <span style="font-family: monospace; font-size: 0.82rem; color: var(--text-muted); font-weight: 700;">CÓDIGO: ${escapeHtml(product.code)}</span>
        <h2 style="font-size: 1.5rem; font-weight: 800; color: var(--text-primary); margin: 0.25rem 0 0.65rem 0;">${escapeHtml(product.name)}</h2>

        <div style="display: inline-flex; align-items: center; gap: 0.5rem; background: #f5f3ff; border: 1px solid #ddd6fe; color: #59338f; padding: 0.45rem 0.85rem; border-radius: 8px; font-size: 0.84rem; font-weight: 700; margin-bottom: 1.15rem;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span>Prazo de Produção: <strong>${product.production_days || 7} dias</strong> (Pronto em aprox. ${new Date(Date.now() + (product.production_days || 7) * 86400000).toLocaleDateString('pt-BR')})</span>
        </div>

        <div style="background: #f8fafc; border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem; margin-bottom: 1.5rem;">
          <h4 style="font-size: 0.85rem; font-weight: 700; text-transform: uppercase; color: var(--text-muted); margin-bottom: 0.4rem;">Descrição e Especificações do Produto</h4>
          <p style="font-size: 0.92rem; color: var(--text-secondary); line-height: 1.65; white-space: pre-line; margin: 0;">${escapeHtml(product.description || 'Sem descrição adicional.')}</p>
        </div>

        <h4 style="font-size: 0.9rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.5rem;">Tabela de Preços por Tiragem (Escolha a quantidade):</h4>
        <div class="store-tier-pills" style="grid-template-columns: repeat(6, 1fr); margin-bottom: 1.5rem;">
          ${tiers.map(t => {
            const tPrice = getStoreTierPriceJS(product, t);
            const isSel = t === activeTier;
            return `
              <button type="button" class="store-tier-pill ${isSel ? 'active' : ''}" onclick="selectedTierByProduct[${product.id}]=${t}; openStoreProductDetailPage(${product.id});">
                <span>${t} pçs</span>
                <small>${formatCurrencyBR(tPrice)}/un</small>
              </button>
            `;
          }).join('')}
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; background: var(--primary-light); border: 1px solid var(--primary); border-radius: 10px; padding: 1.25rem; margin-bottom: 1.25rem;">
          <div>
            <span style="font-size: 0.82rem; color: var(--text-secondary); display: block;">Tiragem Selecionada: <strong>${activeTier} peças</strong></span>
            <span style="font-size: 0.9rem; color: var(--text-primary);">Valor Unitário: <strong>${formatCurrencyBR(unitPrice)}</strong></span>
          </div>
          <div style="text-align: right;">
            <span style="font-size: 0.8rem; color: var(--text-secondary); display: block;">Total para ${activeTier} pçs</span>
            <strong style="font-size: 1.4rem; color: var(--primary); font-weight: 800;">${formatCurrencyBR(totalLot)}</strong>
          </div>
        </div>

        <div style="display: flex; gap: 1rem;">
          <button type="button" class="btn btn-primary" onclick="addStoreProductToCart(${product.id}, true)" style="flex: 1; padding: 0.85rem; font-size: 0.95rem; font-weight: 800;">
            Adicionar ${activeTier} pçs ao Carrinho da Loja
          </button>
        </div>
      </div>
    </div>
  `;

  switchTab('page-store-product-detail');
}
window.openStoreProductDetailPage = openStoreProductDetailPage;

// --------------------------------------------------------------------------
// 4. CARRINHO DA LOJA & CHECKOUT (ENVIO FLOW vs ENVIO NORMAL)
// --------------------------------------------------------------------------

async function addStoreProductToCart(productId, goToCart = false) {
  const tier = selectedTierByProduct[productId] || 20;
  try {
    const res = await fetch('/api/store/cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_product_id: productId, tier_qty: tier })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao adicionar ao carrinho.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    await loadStoreCart();
    if (goToCart) {
      switchTab('tab-store-cart');
    }
  } catch (err) {
    alert(err.message);
  }
}
window.addStoreProductToCart = addStoreProductToCart;

async function loadStoreCart() {
  try {
    const res = await fetch('/api/store/cart');
    const data = await res.json();
    const methods = (data && Array.isArray(data.payment_methods) && data.payment_methods.length > 0)
      ? data.payment_methods
      : ['30 DIAS BOLETO'];
    storeCartState = data && Array.isArray(data.items)
      ? { ...data, payment_methods: methods }
      : { items: [], subtotal: 0, total_pieces: 0, payment_methods: methods };

    if (!selectedStorePaymentMethod || !methods.includes(selectedStorePaymentMethod)) {
      selectedStorePaymentMethod = methods[0];
    }

    const count = storeCartState.items.length;
    const sidebarBadge = document.getElementById('sidebar-store-cart-badge');
    const catalogBadge = document.getElementById('store-catalog-cart-badge');

    if (sidebarBadge) {
      sidebarBadge.textContent = count;
      sidebarBadge.style.display = count > 0 ? 'inline-block' : 'none';
    }
    if (catalogBadge) {
      catalogBadge.textContent = count;
    }

    renderStoreCartTable();
    renderStoreCartPaymentMethods();
    if (typeof loadNetworkBillingOptions === 'function') {
      await loadNetworkBillingOptions('store-checkout-billing-select');
    }
    updateStoreCheckoutTotals();
  } catch (err) {
    console.error('Erro ao carregar carrinho da loja:', err);
  }
}
window.loadStoreCart = loadStoreCart;

function renderStoreCartPaymentMethods() {
  const listEl = document.getElementById('store-cart-payment-methods-list');
  if (!listEl) return;

  const methods = (storeCartState && Array.isArray(storeCartState.payment_methods) && storeCartState.payment_methods.length > 0)
    ? storeCartState.payment_methods
    : ['30 DIAS BOLETO'];

  if (!selectedStorePaymentMethod || !methods.includes(selectedStorePaymentMethod)) {
    selectedStorePaymentMethod = methods[0];
  }

  listEl.innerHTML = methods.map((m, idx) => {
    const isSel = selectedStorePaymentMethod === m;
    return `
      <div onclick="selectStorePaymentMethodByIndex(${idx})" style="border: 2px solid ${isSel ? 'var(--primary)' : 'var(--border-color)'}; background: ${isSel ? 'var(--primary-light)' : '#ffffff'}; border-radius: 10px; padding: 0.95rem 1.15rem; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; transition: all 0.15s ease;">
        <div style="display: flex; align-items: center; gap: 0.65rem;">
          <div style="width: 18px; height: 18px; border-radius: 50%; border: 2px solid ${isSel ? 'var(--primary)' : '#94a3b8'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
            ${isSel ? '<div style="width: 9px; height: 9px; border-radius: 50%; background: var(--primary);"></div>' : ''}
          </div>
          <div>
            <div style="font-weight: 800; font-size: 0.92rem; color: var(--text-primary);">${escapeHtml(m)}</div>
            <div style="font-size: 0.76rem; color: var(--text-muted);">Condição liberada para sua empresa</div>
          </div>
        </div>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${isSel ? 'var(--primary)' : '#94a3b8'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
      </div>
    `;
  }).join('');
}

function selectStorePaymentMethodByIndex(idx) {
  const methods = (storeCartState && Array.isArray(storeCartState.payment_methods) && storeCartState.payment_methods.length > 0)
    ? storeCartState.payment_methods
    : ['30 DIAS BOLETO'];
  if (!methods[idx]) return;
  selectedStorePaymentMethod = methods[idx];
  renderStoreCartPaymentMethods();
  updateStoreCheckoutTotals();
}
window.selectStorePaymentMethodByIndex = selectStorePaymentMethodByIndex;

function renderStoreCartTable() {
  const tbody = document.getElementById('store-cart-tbody');
  if (!tbody) return;

  if (!storeCartState.items || storeCartState.items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 2rem;">Seu carrinho da loja está vazio. Acesse a Vitrine da Loja para escolher seus produtos.</td></tr>';
    return;
  }

  const tiers = [20, 50, 100, 200, 500, 1000];

  tbody.innerHTML = storeCartState.items.map(item => {
    const img = item.image_url || '/images/logow2.png';
    const isStandardTier = tiers.includes(item.tier_qty);
    return `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 0.75rem;">
            <img src="${escapeHtml(img)}" style="width: 46px; height: 46px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color);">
            <div>
              <div style="font-weight: 700; color: var(--text-primary);">${escapeHtml(item.name)}</div>
              <div style="font-size: 0.76rem; color: var(--text-muted); font-family: monospace;">${escapeHtml(item.code)} • <span style="color: var(--primary); font-family: inherit; font-weight: 700;">Prazo: ${item.production_days || 7} dias</span></div>
            </div>
          </div>
        </td>
        <td>
          <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
            <select onchange="changeStoreCartItemTier(${item.cart_item_id}, this.value)" title="Selecionar tiragem padrão" style="padding: 0.45rem 0.65rem; border: 1px solid var(--border-color); border-radius: 6px; font-weight: 700; background: #fff;">
              ${!isStandardTier ? `<option value="${item.tier_qty}" selected>Personalizado (${item.tier_qty} pçs)</option>` : ''}
              ${tiers.map(t => `<option value="${t}" ${t === item.tier_qty ? 'selected' : ''}>Lote ${t} pçs</option>`).join('')}
            </select>
            <div style="display: flex; align-items: center; gap: 0.35rem;">
              <input type="number" id="cart-custom-qty-${item.cart_item_id}" min="1" value="${item.tier_qty}" 
                     placeholder="Ex: 22" 
                     title="Digite a quantidade exata desejada (ex: 22 peças)"
                     onkeydown="if(event.key==='Enter'){ event.preventDefault(); changeStoreCartItemTier(${item.cart_item_id}, this.value); }"
                     style="width: 82px; padding: 0.45rem 0.55rem; border: 1px solid var(--border-color); border-radius: 6px; font-weight: 700; text-align: center;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="changeStoreCartItemTier(${item.cart_item_id}, document.getElementById('cart-custom-qty-${item.cart_item_id}').value)" style="padding: 0.45rem 0.65rem; font-size: 0.76rem; font-weight: 700;">
                Aplicar Qtd
              </button>
            </div>
          </div>
          <small style="display: block; color: var(--text-muted); font-size: 0.73rem; margin-top: 0.25rem;">Escolha o lote ou digite a quantidade exata (ex: 22 pçs)</small>
        </td>
        <td style="font-weight: 600;">${formatCurrencyBR(item.unit_price)} / un</td>
        <td style="font-weight: 800; color: var(--primary);">${formatCurrencyBR(item.total_price)}</td>
        <td>
          <button type="button" class="btn btn-secondary btn-sm" style="color: #ef4444; border-color: #fecaca;" onclick="removeStoreCartItem(${item.cart_item_id})">Remover</button>
        </td>
      </tr>
    `;
  }).join('');
}

async function changeStoreCartItemTier(cartItemId, newTier) {
  const parsed = parseInt(newTier, 10);
  if (isNaN(parsed) || parsed < 1) {
    alert('Informe uma quantidade válida (mínimo 1 peça).');
    return;
  }
  try {
    const res = await fetch(`/api/store/cart/${cartItemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier_qty: parsed })
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Erro ao atualizar quantidade.');
      return;
    }
    selectedStoreFreightQuote = null;
    await loadStoreCart();
    if (typeof showToast === 'function') showToast(`Quantidade atualizada para ${parsed} peças.`, 'success');
    if (selectedStoreDeliveryType === 'normal' && document.getElementById('store-dest-cep')?.value) {
      quoteStoreCartFreight();
    }
  } catch (err) {
    console.error(err);
  }
}
window.changeStoreCartItemTier = changeStoreCartItemTier;

async function removeStoreCartItem(cartItemId) {
  try {
    await fetch(`/api/store/cart/${cartItemId}`, { method: 'DELETE' });
    selectedStoreFreightQuote = null;
    await loadStoreCart();
  } catch (err) {
    console.error(err);
  }
}
window.removeStoreCartItem = removeStoreCartItem;

async function clearStoreCart() {
  if (!storeCartState.items || storeCartState.items.length === 0) return;
  if (!confirm('Deseja limpar todos os produtos do carrinho da loja?')) return;
  try {
    await fetch('/api/store/cart', { method: 'DELETE' });
    selectedStoreFreightQuote = null;
    await loadStoreCart();
  } catch (err) {
    console.error(err);
  }
}
window.clearStoreCart = clearStoreCart;

function selectStoreDeliveryType(type) {
  selectedStoreDeliveryType = type === 'normal' ? 'normal' : 'flow';

  const cardFlow = document.getElementById('card-delivery-flow');
  const cardNormal = document.getElementById('card-delivery-normal');
  const normalSection = document.getElementById('store-normal-shipping-section');

  if (selectedStoreDeliveryType === 'flow') {
    if (cardFlow) {
      cardFlow.style.borderColor = 'var(--primary)';
      cardFlow.style.background = 'var(--primary-light)';
    }
    if (cardNormal) {
      cardNormal.style.borderColor = 'var(--border-color)';
      cardNormal.style.background = '#ffffff';
    }
    if (normalSection) normalSection.classList.add('hidden');
  } else {
    if (cardNormal) {
      cardNormal.style.borderColor = 'var(--primary)';
      cardNormal.style.background = 'var(--primary-light)';
    }
    if (cardFlow) {
      cardFlow.style.borderColor = 'var(--border-color)';
      cardFlow.style.background = '#ffffff';
    }
    if (normalSection) normalSection.classList.remove('hidden');
  }

  updateStoreCheckoutTotals();
}
window.selectStoreDeliveryType = selectStoreDeliveryType;

function updateStoreCheckoutTotals() {
  const subtotal = parseFloat(storeCartState.subtotal) || 0;
  const freight = (selectedStoreDeliveryType === 'normal' && selectedStoreFreightQuote)
    ? (parseFloat(selectedStoreFreightQuote.final_price) || 0)
    : 0;
  const total = subtotal + freight;

  const subEl = document.getElementById('store-checkout-subtotal');
  const prodInfoEl = document.getElementById('store-checkout-production-info');
  const delivEl = document.getElementById('store-checkout-delivery-label');
  const payEl = document.getElementById('store-checkout-payment-label');
  const freightEl = document.getElementById('store-checkout-freight');
  const totalEl = document.getElementById('store-checkout-total');

  if (subEl) subEl.textContent = formatCurrencyBR(subtotal);
  if (prodInfoEl) {
    if (!storeCartState.items || storeCartState.items.length === 0) {
      prodInfoEl.textContent = '-';
    } else {
      const maxDays = storeCartState.items.reduce((m, it) => Math.max(m, parseInt(it.production_days, 10) || 7), 1);
      const readyDateStr = new Date(Date.now() + maxDays * 86400000).toLocaleDateString('pt-BR');
      prodInfoEl.textContent = `${maxDays} dias (Pronto em ${readyDateStr})`;
    }
  }
  if (delivEl) {
    delivEl.textContent = selectedStoreDeliveryType === 'flow'
      ? 'Envio Flow'
      : (selectedStoreFreightQuote ? `${selectedStoreFreightQuote.carrier} (${selectedStoreFreightQuote.service})` : 'Envio Direto (Selecione o frete)');
  }
  if (payEl) {
    payEl.textContent = selectedStorePaymentMethod || '30 DIAS BOLETO';
  }
  const billTargetEl = document.getElementById('store-checkout-billing-target-label');
  if (billTargetEl) {
    const sel = document.getElementById('store-checkout-billing-select');
    const opt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
    if (opt) {
      const bName = opt.getAttribute('data-name') || '';
      const bCnpj = opt.getAttribute('data-cnpj') || '';
      billTargetEl.textContent = bCnpj ? `${bName} (${bCnpj})` : bName;
    } else {
      billTargetEl.textContent = '-';
    }
  }
  if (freightEl) freightEl.textContent = formatCurrencyBR(freight);
  if (totalEl) totalEl.textContent = formatCurrencyBR(total);
  renderStoreBudgetIndicators(total);
}

function renderStoreBudgetIndicators(orderTotal = 0) {
  const budget = storeCartState && storeCartState.store_budget ? storeCartState.store_budget : null;
  const catalogBanner = document.getElementById('store-catalog-budget-banner');
  const checkoutNotice = document.getElementById('store-checkout-budget-notice');

  if (!budget || !budget.has_limit) {
    if (catalogBanner) {
      catalogBanner.classList.add('hidden');
      catalogBanner.innerHTML = '';
    }
    if (checkoutNotice) {
      checkoutNotice.classList.add('hidden');
      checkoutNotice.innerHTML = '';
    }
    return;
  }

  const limit = parseFloat(budget.limit) || 0;
  const used = parseFloat(budget.used) || 0;
  const remaining = Math.max(0, parseFloat(budget.remaining) || 0);
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const barColor = remaining <= 0 ? '#dc2626' : (pct >= 80 ? '#d97706' : '#16a34a');

  if (catalogBanner) {
    catalogBanner.classList.remove('hidden');
    catalogBanner.innerHTML = `
      <div style="background: #faf5ff; border: 1px solid #ddd6fe; border-radius: 10px; padding: 0.9rem 1.15rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;">
        <div>
          <div style="font-size: 0.72rem; font-weight: 800; text-transform: uppercase; color: #6b21a8;">Verba da Sede na Loja Virtual</div>
          <div style="font-size: 0.84rem; color: #3b0764; margin-top: 0.15rem;">
            Saldo disponível para aprovação automática: <strong style="color: ${remaining <= 0 ? '#dc2626' : '#15803d'}; font-size: 0.96rem;">${formatCurrencyBR(remaining)}</strong>
            <span style="color: #6b21a8; font-size: 0.78rem; margin-left: 0.45rem;">(Utilizado: ${formatCurrencyBR(used)} de ${formatCurrencyBR(limit)})</span>
          </div>
          <div style="font-size: 0.74rem; color: #6b21a8; margin-top: 0.15rem;">
            Pedidos acima do saldo disponível continuam permitidos e serão enviados para aprovação da Conta Mãe.
          </div>
        </div>
        <div style="min-width: 180px; flex: 0 1 220px;">
          <div style="display: flex; justify-content: space-between; font-size: 0.72rem; font-weight: 700; color: #5b21b6; margin-bottom: 4px;">
            <span>Uso da verba</span>
            <span>${pct}%</span>
          </div>
          <div style="height: 7px; width: 100%; background: #e9d5ff; border-radius: 999px; overflow: hidden;">
            <div style="height: 100%; width: ${pct}%; background: ${barColor};"></div>
          </div>
        </div>
      </div>
    `;
  }

  if (checkoutNotice) {
    checkoutNotice.classList.remove('hidden');
    const numericOrder = parseFloat(orderTotal) || 0;
    const withinBudget = numericOrder <= remaining + 0.001;

    if (withinBudget) {
      checkoutNotice.innerHTML = `
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 0.65rem 0.8rem; font-size: 0.76rem; color: #166534; line-height: 1.4;">
          <strong>Dentro da verba disponível (${formatCurrencyBR(remaining)})</strong><br>
          Este pedido será <strong>aprovado automaticamente</strong> ao finalizar (saldo restante após compra: <strong>${formatCurrencyBR(Math.max(0, remaining - numericOrder))}</strong>).
        </div>
      `;
    } else {
      checkoutNotice.innerHTML = `
        <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 0.65rem 0.8rem; font-size: 0.76rem; color: #92400e; line-height: 1.4;">
          <strong>Acima do saldo da verba (${formatCurrencyBR(remaining)} disponível)</strong><br>
          Você pode finalizar normalmente — o pedido será enviado para <strong>aprovação da Conta Mãe (Matriz)</strong>.
        </div>
      `;
    }
  }
}

async function lookupStoreCep(cepVal) {
  const clean = (cepVal || '').replace(/\D/g, '');
  if (clean.length !== 8) return;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
    const data = await res.json();
    if (!data.erro) {
      if (data.logradouro) document.getElementById('store-dest-address').value = data.logradouro;
      if (data.bairro) document.getElementById('store-dest-neighborhood').value = data.bairro;
      if (data.localidade) document.getElementById('store-dest-city').value = data.localidade;
      if (data.uf) document.getElementById('store-dest-state').value = data.uf;
      quoteStoreCartFreight();
    }
  } catch (e) {
    console.error('Erro ViaCEP loja:', e);
  }
}
window.lookupStoreCep = lookupStoreCep;

async function fillStoreAddressFromSaved() {
  try {
    const res = await fetch('/api/addresses');
    const addrs = await res.json();
    if (!addrs || addrs.length === 0) {
      alert('Você ainda não possui endereços cadastrados na aba Meus Endereços.');
      return;
    }
    const addr = addrs.find(a => a.is_default) || addrs[0];
    document.getElementById('store-dest-recipient').value = addr.recipient_name || addr.title || '';
    document.getElementById('store-dest-cep').value = addr.cep || '';
    document.getElementById('store-dest-address').value = addr.address || '';
    document.getElementById('store-dest-number').value = addr.number || '';
    document.getElementById('store-dest-complement').value = addr.complement || '';
    document.getElementById('store-dest-neighborhood').value = addr.neighborhood || '';
    document.getElementById('store-dest-city').value = addr.city || '';
    document.getElementById('store-dest-state').value = addr.state || '';
    quoteStoreCartFreight();
  } catch (err) {
    console.error(err);
  }
}
window.fillStoreAddressFromSaved = fillStoreAddressFromSaved;

async function quoteStoreCartFreight() {
  const cep = document.getElementById('store-dest-cep')?.value.trim();
  const listEl = document.getElementById('store-freight-quotes-list');
  if (!listEl) return;

  if (!cep) {
    alert('Informe o CEP de destino para calcular o frete.');
    return;
  }

  listEl.innerHTML = '<div style="padding: 1rem; color: var(--text-muted);">Calculando cubagem dos lotes e cotando transportadoras...</div>';

  try {
    const res = await fetch('/api/store/quote-freight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dest_cep: cep })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao cotar frete.');

    const quotes = data.quotes || [];
    if (quotes.length === 0) {
      listEl.innerHTML = '<div style="padding: 1rem; color: #ef4444;">Nenhuma transportadora disponível para este CEP.</div>';
      return;
    }

    selectedStoreFreightQuote = quotes[0];
    renderStoreFreightQuotes(quotes);
    updateStoreCheckoutTotals();
  } catch (err) {
    listEl.innerHTML = `<div style="padding: 1rem; color: #ef4444;">${escapeHtml(err.message)}</div>`;
  }
}
window.quoteStoreCartFreight = quoteStoreCartFreight;

function renderStoreFreightQuotes(quotes) {
  const listEl = document.getElementById('store-freight-quotes-list');
  if (!listEl) return;

  listEl.innerHTML = quotes.map((q, idx) => {
    const isSel = selectedStoreFreightQuote && selectedStoreFreightQuote.carrier === q.carrier && selectedStoreFreightQuote.service === q.service;
    return `
      <div onclick="selectStoreFreightOption(${idx})" style="border: 2px solid ${isSel ? 'var(--primary)' : 'var(--border-color)'}; background: ${isSel ? 'var(--primary-light)' : '#ffffff'}; border-radius: 8px; padding: 0.9rem 1rem; cursor: pointer; transition: all 0.15s ease;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
          <strong style="color: var(--text-primary); font-size: 0.9rem;">${escapeHtml(q.carrier)} — ${escapeHtml(q.service)}</strong>
          <strong style="color: var(--primary); font-size: 1rem;">${formatCurrencyBR(q.final_price)}</strong>
        </div>
        <div style="font-size: 0.8rem; color: var(--text-muted);">Prazo estimado após produção: ${q.delivery_days} dias úteis</div>
      </div>
    `;
  }).join('');

  window._lastStoreQuotes = quotes;
}

function selectStoreFreightOption(idx) {
  if (!window._lastStoreQuotes || !window._lastStoreQuotes[idx]) return;
  selectedStoreFreightQuote = window._lastStoreQuotes[idx];
  renderStoreFreightQuotes(window._lastStoreQuotes);
  updateStoreCheckoutTotals();
}
window.selectStoreFreightOption = selectStoreFreightOption;

async function submitStoreCheckout() {
  if (!storeCartState.items || storeCartState.items.length === 0) {
    alert('Adicione pelo menos um produto ao carrinho da loja antes de finalizar.');
    return;
  }

  const billingSel = document.getElementById('store-checkout-billing-select');
  const selectedBillOpt = billingSel && billingSel.selectedIndex >= 0 ? billingSel.options[billingSel.selectedIndex] : null;

  const payload = {
    delivery_type: selectedStoreDeliveryType,
    payment_method: selectedStorePaymentMethod || '30 DIAS BOLETO',
    billing_client_id: selectedBillOpt ? parseInt(selectedBillOpt.value, 10) : null,
    billing_cnpj: selectedBillOpt ? (selectedBillOpt.getAttribute('data-cnpj') || '') : '',
    billing_name: selectedBillOpt ? (selectedBillOpt.getAttribute('data-name') || '') : '',
    notes: document.getElementById('store-order-notes')?.value.trim() || ''
  };

  if (selectedStoreDeliveryType === 'normal') {
    const recipient = document.getElementById('store-dest-recipient')?.value.trim();
    const cep = document.getElementById('store-dest-cep')?.value.trim();
    const address = document.getElementById('store-dest-address')?.value.trim();
    const number = document.getElementById('store-dest-number')?.value.trim();
    const complement = document.getElementById('store-dest-complement')?.value.trim();
    const neighborhood = document.getElementById('store-dest-neighborhood')?.value.trim();
    const city = document.getElementById('store-dest-city')?.value.trim();
    const state = document.getElementById('store-dest-state')?.value.trim();

    if (!recipient || !cep || !address || !number || !city) {
      alert('Preencha todos os campos obrigatórios do endereço de entrega.');
      return;
    }
    if (!selectedStoreFreightQuote) {
      alert('Realize a cotação e selecione uma opção de frete para o Envio Normal.');
      return;
    }

    payload.recipient_name = recipient;
    payload.dest_cep = cep;
    payload.dest_address = address;
    payload.dest_number = number;
    payload.dest_complement = complement;
    payload.dest_neighborhood = neighborhood;
    payload.dest_city = city;
    payload.dest_state = state;
    payload.selected_carrier = selectedStoreFreightQuote.carrier;
    payload.selected_service = selectedStoreFreightQuote.service;
    payload.freight_price = selectedStoreFreightQuote.final_price;
    payload.delivery_days = selectedStoreFreightQuote.delivery_days;
  }

  const btn = document.getElementById('btn-submit-store-order');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/store/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao finalizar pedido.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    selectedStoreFreightQuote = null;
    if (document.getElementById('store-order-notes')) document.getElementById('store-order-notes').value = '';
    await loadStoreCart();
    switchTab('tab-store-orders');
  } catch (err) {
    alert(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.submitStoreCheckout = submitStoreCheckout;

// --------------------------------------------------------------------------
// 5. MEUS PEDIDOS DA LOJA (CLIENTE), DETALHES DO PEDIDO & PRODUÇÃO (ADMIN)
// --------------------------------------------------------------------------

let allClientStoreOrders = [];
let storeOrderDetailReturnTab = 'tab-store-orders';

function getStoreOrderStatusBadge(status) {
  switch (status) {
    case 'aguardando_aprovacao_mae':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #7c3aed; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Aguard. Aprovação Matriz</span>`;
    case 'recusado_matriz':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #dc2626; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Recusado pela Matriz</span>`;
    case 'em_aberto':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #d97706; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Em aberto</span>`;
    case 'aguardando_producao':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #ea580c; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Aguardando produção</span>`;
    case 'em_producao':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #2563eb; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Em produção</span>`;
    case 'produzido_estoque_flow':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #59338f; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">No estoque Flow</span>`;
    case 'enviado':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #059669; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Enviado ao cliente</span>`;
    case 'cancelado':
      return `<span style="display: inline-flex; align-items: center; background: transparent; color: #dc2626; padding: 2px 6px; font-size: 0.85rem; font-weight: 700;">Cancelado</span>`;
    default:
      return `<span style="font-size: 0.85rem; font-weight: 700; color: #64748b;">${escapeHtml(status)}</span>`;
  }
}

function getStoreDeliveryTypeBadge(isFlow) {
  if (isFlow) {
    return `<span style="display: inline-flex; align-items: center; gap: 4px; background: #59338f; color: #ffffff; padding: 2px 8px; border-radius: 4px; font-size: 0.68rem; font-weight: 700; width: fit-content; line-height: 1.3;">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
      <span>Envio Flow</span>
    </span>`;
  }
  return `<span style="display: inline-flex; align-items: center; gap: 4px; background: #334155; color: #ffffff; padding: 2px 8px; border-radius: 4px; font-size: 0.68rem; font-weight: 700; width: fit-content; line-height: 1.3;">
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
    <span>Envio Direto</span>
  </span>`;
}

function getOrderReadyDateText(order) {
  const prodDays = parseInt(order.production_days, 10) || 7;
  let readyDateStr = '-';
  if (order.estimated_ready_date) {
    readyDateStr = formatServerDate(order.estimated_ready_date);
  } else if (order.created_at) {
    const base = parseServerDate(order.created_at);
    if (base) {
      readyDateStr = formatServerDate(new Date(base.getTime() + prodDays * 86400000));
    }
  }
  return { prodDays, readyDateStr };
}

async function loadClientStoreOrders() {
  const container = document.getElementById('client-store-orders-list');
  if (!container) return;

  container.innerHTML = '<div class="card" style="text-align: center; padding: 2rem; color: var(--text-muted);">Carregando seus pedidos...</div>';

  try {
    const res = await fetch('/api/store/orders');
    const orders = await res.json();
    allClientStoreOrders = Array.isArray(orders) ? orders : [];
    renderClientStoreOrders();
  } catch (err) {
    container.innerHTML = '<div class="card" style="color: #ef4444; padding: 1.5rem;">Erro ao carregar pedidos.</div>';
  }
}
window.loadClientStoreOrders = loadClientStoreOrders;

function handleClientOrdersPeriodChange(periodVal) {
  const fromEl = document.getElementById('filter-client-orders-date-from');
  const toEl = document.getElementById('filter-client-orders-date-to');

  if (periodVal !== 'custom') {
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
  }
  renderClientStoreOrders();
}
window.handleClientOrdersPeriodChange = handleClientOrdersPeriodChange;

function handleClientOrdersCustomDateChange() {
  const periodEl = document.getElementById('filter-client-orders-period');
  const fromVal = document.getElementById('filter-client-orders-date-from')?.value || '';
  const toVal = document.getElementById('filter-client-orders-date-to')?.value || '';

  if ((fromVal || toVal) && periodEl) {
    periodEl.value = 'custom';
  }
  renderClientStoreOrders();
}
window.handleClientOrdersCustomDateChange = handleClientOrdersCustomDateChange;

function clearClientStoreOrdersFilters() {
  const periodEl = document.getElementById('filter-client-orders-period');
  const fromEl = document.getElementById('filter-client-orders-date-from');
  const toEl = document.getElementById('filter-client-orders-date-to');
  const statusEl = document.getElementById('filter-client-orders-status');

  if (periodEl) periodEl.value = 'all';
  if (fromEl) fromEl.value = '';
  if (toEl) toEl.value = '';
  if (statusEl) statusEl.value = '';

  renderClientStoreOrders();
}
window.clearClientStoreOrdersFilters = clearClientStoreOrdersFilters;

function renderClientStoreOrders() {
  const container = document.getElementById('client-store-orders-list');
  const countEl = document.getElementById('client-store-orders-count');
  if (!container) return;

  if (!allClientStoreOrders || allClientStoreOrders.length === 0) {
    if (countEl) countEl.textContent = '0 pedidos';
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 2.5rem;">
        <h3 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 0.4rem;">Você ainda não realizou pedidos na Loja Virtual</h3>
        <p style="color: var(--text-muted); font-size: 0.86rem; margin-bottom: 1rem;">Acesse a Vitrine da Loja para escolher seus produtos personalizados.</p>
        <button type="button" class="btn btn-primary" onclick="switchTab('tab-store-catalog')">Ir para a Vitrine da Loja</button>
      </div>
    `;
    return;
  }

  const periodFilter = document.getElementById('filter-client-orders-period')?.value || 'all';
  const dateFromStr = document.getElementById('filter-client-orders-date-from')?.value || '';
  const dateToStr = document.getElementById('filter-client-orders-date-to')?.value || '';
  const statusFilter = document.getElementById('filter-client-orders-status')?.value || '';

  let filtered = [...allClientStoreOrders];

  // 1. Filtro por Status
  if (statusFilter) {
    filtered = filtered.filter(o => o.status === statusFilter);
  }

  // 2. Filtro por Período / Intervalo de Datas / Últimos Pedidos
  const now = new Date();
  if (periodFilter === '7d' || periodFilter === '30d' || periodFilter === '90d') {
    const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
    const cutoff = new Date(now.getTime() - daysMap[periodFilter] * 86400000);
    filtered = filtered.filter(o => {
      if (!o.created_at) return false;
      const d = parseServerDate(o.created_at);
      return d && d >= cutoff;
    });
  } else if (dateFromStr || dateToStr) {
    const startTs = dateFromStr ? new Date(dateFromStr + 'T00:00:00-03:00').getTime() : null;
    const endTs = dateToStr ? new Date(dateToStr + 'T23:59:59-03:00').getTime() : null;
    filtered = filtered.filter(o => {
      if (!o.created_at) return false;
      const ts = getServerTimestamp(o.created_at);
      if (isNaN(ts)) return false;
      if (startTs !== null && ts < startTs) return false;
      if (endTs !== null && ts > endTs) return false;
      return true;
    });
  }

  if (periodFilter === 'last5') {
    filtered = filtered.slice(0, 5);
  } else if (periodFilter === 'last10') {
    filtered = filtered.slice(0, 10);
  }

  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'pedido encontrado' : 'pedidos encontrados'}`;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 2.25rem; color: var(--text-muted);">
        Nenhum pedido encontrado com os filtros selecionados.
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(o => {
    const dateStr = formatServerDate(o.created_at);
    const isFlow = o.delivery_type === 'flow';
    const { prodDays, readyDateStr } = getOrderReadyDateText(o);

    // Todos os cards com fundo branco normal e barra frontal colorida para diferenciar
    const cardBg = '#ffffff';
    const cardBorder = '1px solid #e2e8f0';
    const cardLeftAccent = isFlow ? '5px solid #59338f' : '5px solid #334155';

    return `
      <div class="card" style="padding: 1.35rem 1.5rem; background: ${cardBg}; border: ${cardBorder}; border-left: ${cardLeftAccent}; border-radius: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.85rem; margin-bottom: 1rem; flex-wrap: wrap; gap: 0.75rem;">
          <div style="display: flex; flex-direction: column; align-items: flex-start; gap: 0.3rem;">
            ${getStoreDeliveryTypeBadge(isFlow)}
            <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
              <span style="font-family: monospace; font-weight: 800; font-size: 1.05rem; color: var(--primary);">${escapeHtml(o.code)}</span>
              <span style="font-size: 0.82rem; color: #475569;">Realizado em ${dateStr}</span>
              ${o.branch_number ? `<span style="font-size: 0.78rem; font-weight: 700; color: #59338f;">Sede Nº ${escapeHtml(o.branch_number)} — ${escapeHtml(o.client_name || '')}</span>` : (o.client_name ? `<span style="font-size: 0.78rem; font-weight: 700; color: #334155;">${escapeHtml(o.client_name)}</span>` : '')}
              ${(o.billing_name || o.billing_cnpj) ? `<span style="font-size: 0.78rem; font-weight: 700; color: #0f172a;">Faturar para: ${escapeHtml(o.billing_name || '')} ${o.billing_cnpj ? '(' + escapeHtml(o.billing_cnpj) + ')' : ''}</span>` : ''}
              ${Number(o.auto_approved_by_budget) === 1 ? `<span style="font-size: 0.72rem; font-weight: 700; color: #15803d; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 2px 7px; border-radius: 6px;">Aprovado via verba da sede</span>` : ''}
              ${Number(o.budget_exceeded) === 1 ? `<span style="font-size: 0.72rem; font-weight: 700; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; padding: 2px 7px; border-radius: 6px;">Ultrapassou a verba da sede</span>` : ''}
            </div>
            ${o.status === 'recusado_matriz' && o.mother_rejection_reason ? `<div style="font-size: 0.78rem; color: #dc2626; font-weight: 700;">Motivo da Recusa (Matriz): ${escapeHtml(o.mother_rejection_reason)}</div>` : ''}
          </div>
          <div style="display: flex; gap: 0.85rem; align-items: center; flex-wrap: wrap;">
            ${getStoreOrderStatusBadge(o.status)}
            ${(o.status === 'aguardando_aprovacao_mae' && (!currentAuthUser?.parent_client_id || currentRole === 'admin')) ? `
              <button type="button" class="btn btn-primary btn-sm" onclick="handleMotherOrderApproval(${o.id}, 'approve')" style="background: #16a34a; border-color: #16a34a; font-weight: 700; padding: 0.38rem 0.75rem;">Aprovar Pedido</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="handleMotherOrderApproval(${o.id}, 'reject')" style="color: #dc2626; border-color: #fecaca; font-weight: 700; padding: 0.38rem 0.75rem;">Recusar</button>
            ` : ''}
            ${o.nf_url ? `<a href="${escapeHtml(o.nf_url)}" download target="_blank" class="btn btn-secondary btn-sm" style="background: #ffffff; font-weight: 700; border: 1px solid #86efac; color: #15803d; padding: 0.4rem 0.75rem; text-decoration: none;">Baixar NF</a>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" onclick="openStoreOrderDetailPage(${o.id}, 'tab-store-orders')" style="background: #ffffff; font-weight: 700; border: 1px solid #cbd5e1; color: #0f172a; padding: 0.4rem 0.85rem;">
              Ver Mais / Resumo
            </button>
          </div>
        </div>

        <div style="background: #ffffff; padding: 0; border: none;">
          <div style="font-size: 0.76rem; font-weight: 800; text-transform: uppercase; color: #475569; margin-bottom: 0.65rem;">Resumo dos Itens Encomendados</div>
          <div style="display: flex; flex-direction: column; gap: 0.65rem;">
            ${(o.items || []).map((it, idx, arr) => {
              const thumbImg = it.product_image || '/images/logow2.png';
              const itemDays = it.production_days || prodDays;
              const isLast = idx === arr.length - 1;
              return `
                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.86rem; ${!isLast ? 'padding-bottom: 0.55rem; border-bottom: 1px dashed #e2e8f0;' : ''} gap: 1rem; flex-wrap: wrap;">
                  <div style="display: flex; align-items: center; gap: 0.85rem;">
                    <img src="${escapeHtml(thumbImg)}" alt="${escapeHtml(it.product_name)}" style="width: 48px; height: 48px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff; flex-shrink: 0;">
                    <div>
                      <div>
                        <strong style="color: #0f172a; font-size: 0.92rem;">${escapeHtml(it.product_name)}</strong>
                        <span style="color: #64748b; font-family: monospace; font-size: 0.78rem; margin-left: 0.35rem;">(${escapeHtml(it.product_code || '')})</span>
                      </div>
                      <div style="font-size: 0.8rem; font-weight: 800; color: #334155; margin-top: 0.2rem;">
                        QUANTIDADE ${it.tier_qty} pçs
                      </div>
                      <div style="font-size: 0.78rem; color: #475569; margin-top: 0.15rem;">
                        Prazo de produção: <strong>${itemDays} dias</strong> • Fica pronto em: <strong style="color: var(--primary);">${readyDateStr}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }).join('');
}
window.renderClientStoreOrders = renderClientStoreOrders;

function openStoreOrderDetailPage(orderId, returnTab) {
  storeOrderDetailReturnTab = returnTab || 'tab-store-orders';
  const backLabel = document.getElementById('store-order-detail-back-label');
  if (backLabel) {
    if (storeOrderDetailReturnTab === 'tab-admin-store-orders') {
      backLabel.textContent = 'Voltar para Fila de Pedidos (Admin)';
    } else if (storeOrderDetailReturnTab === 'tab-billing') {
      backLabel.textContent = 'Voltar para Carteira';
    } else if (storeOrderDetailReturnTab === 'tab-invoices-nf') {
      backLabel.textContent = 'Voltar para Notas Fiscais';
    } else if (storeOrderDetailReturnTab === 'page-client-detail') {
      backLabel.textContent = 'Voltar para Carteira do Cliente';
    } else if (storeOrderDetailReturnTab === 'tab-mother-approvals') {
      backLabel.textContent = 'Voltar para Aprovação de Compras';
    } else {
      backLabel.textContent = 'Voltar para Meus Pedidos';
    }
  }

  const sourceList = [...allClientStoreOrders, ...allAdminStoreOrders, ...allStoreBillingOrders, ...(window.allMotherApprovalOrders || [])];

  const order = sourceList.find(o => o.id === orderId);
  if (!order) {
    alert('Pedido não encontrado.');
    return;
  }

  const container = document.getElementById('store-order-detail-container');
  if (!container) return;

  const isFlow = order.delivery_type === 'flow';
  const dateStr = formatServerDateTime(order.created_at);
  const totalPieces = (order.items || []).reduce((acc, it) => acc + (parseInt(it.tier_qty, 10) || 0), 0);
  const { prodDays, readyDateStr } = getOrderReadyDateText(order);

  container.innerHTML = `
    <div class="card" style="margin-bottom: 1.5rem; background: #ffffff; border: 1px solid #e2e8f0; border-left: 5px solid ${isFlow ? '#59338f' : '#334155'};">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 1rem; margin-bottom: 1.25rem;">
        <div style="display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem;">
          <span style="font-size: 0.78rem; font-weight: 700; text-transform: uppercase; color: #475569;">Resumo do Pedido</span>
          ${getStoreDeliveryTypeBadge(isFlow)}
          <h2 style="font-size: 1.5rem; font-weight: 800; color: var(--text-primary); font-family: monospace; margin: 0.15rem 0;">${escapeHtml(order.code)}</h2>
          <span style="font-size: 0.85rem; color: #475569;">Realizado em ${dateStr} • Prazo de produção: <strong>${prodDays} dias</strong> (Fica pronto em: <strong style="color: var(--primary);">${readyDateStr}</strong>) ${order.client_name ? `• Cliente: <strong>${escapeHtml(order.client_name)}</strong>` : ''}</span>
        </div>
        <div style="display: flex; gap: 0.65rem; align-items: center; flex-wrap: wrap;">
          ${getStoreOrderStatusBadge(order.status)}
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1.25rem; margin-bottom: 1.5rem;">
        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 1.15rem;">
          <h4 style="font-size: 0.82rem; font-weight: 800; text-transform: uppercase; color: #64748b; margin-bottom: 0.5rem;">Modalidade, Prazo e Destino</h4>
          ${isFlow
            ? `<p style="font-size: 0.9rem; color: #0f172a; line-height: 1.6; margin: 0;">
                 <strong>Opção 1 — Envio Flow</strong><br>
                 <strong>Prazo de Produção:</strong> ${prodDays} dias (Previsão de término: <strong>${readyDateStr}</strong>)<br>
                 Assim que a produção terminar, todas as <strong>${totalPieces} peças</strong> serão armazenadas no seu estoque dentro do Personaliza Flow para envios sob demanda.
               </p>`
            : `<p style="font-size: 0.9rem; color: #0f172a; line-height: 1.6; margin: 0;">
                 <strong>Opção 2 — Envio Direto</strong><br>
                 <strong>Prazo de Produção:</strong> ${prodDays} dias (Previsão de término: <strong>${readyDateStr}</strong>)<br>
                 <strong>Destinatário:</strong> ${escapeHtml(order.recipient_name || '-')}<br>
                 <strong>Endereço:</strong> ${escapeHtml(order.dest_address)}, ${escapeHtml(order.dest_number)} ${order.dest_complement ? ' - ' + escapeHtml(order.dest_complement) : ''}<br>
                 <strong>Bairro / Cidade:</strong> ${escapeHtml(order.dest_neighborhood || '-')} — ${escapeHtml(order.dest_city)}/${escapeHtml(order.dest_state)}<br>
                 <strong>CEP:</strong> ${escapeHtml(order.dest_cep)}<br>
                 <strong>Transportadora:</strong> ${escapeHtml(order.selected_carrier)} (${escapeHtml(order.selected_service)})
               </p>`
          }
        </div>

        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 1.15rem;">
          <h4 style="font-size: 0.82rem; font-weight: 800; text-transform: uppercase; color: #64748b; margin-bottom: 0.5rem;">Resumo Financeiro & Faturamento</h4>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.45rem; font-size: 0.9rem;">
            <span style="color: #475569;">Sede Solicitante:</span>
            <strong style="color: #0f172a;">${order.branch_number ? `Sede Nº ${escapeHtml(order.branch_number)} - ` : ''}${escapeHtml(order.client_name || '-')}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.45rem; font-size: 0.9rem;">
            <span style="color: #475569;">Faturar para (CNPJ Pagador):</span>
            <strong style="color: var(--primary);">${escapeHtml(order.billing_name || order.client_name || '-')} ${order.billing_cnpj ? '(' + escapeHtml(order.billing_cnpj) + ')' : ''}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.45rem; font-size: 0.9rem;">
            <span style="color: #475569;">Condição de Faturamento:</span>
            <strong style="color: #0f172a;">${escapeHtml(order.payment_method || '30 DIAS BOLETO')}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.45rem; font-size: 0.9rem;">
            <span style="color: #475569;">Status Financeiro:</span>
            <strong style="color: ${order.payment_status === 'pago' ? '#16a34a' : '#d97706'};">${order.payment_status === 'pago' ? 'Quitado / Pago' : 'Em aberto'}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.45rem; font-size: 0.9rem;">
            <span style="color: #475569;">Total de Peças Encomendadas:</span>
            <strong>${totalPieces} peças</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.45rem; font-size: 0.9rem;">
            <span style="color: #475569;">Subtotal dos Produtos:</span>
            <strong>${formatCurrencyBR(order.subtotal_products)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.65rem; font-size: 0.9rem;">
            <span style="color: #475569;">Frete (${isFlow ? 'Isento - Envio Flow' : escapeHtml(order.selected_carrier || 'Envio Direto')}):</span>
            <strong>${formatCurrencyBR(order.freight_price)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; padding-top: 0.65rem; border-top: 1px solid #e2e8f0; font-size: 1.15rem; font-weight: 800; color: var(--primary);">
            <span>Valor Total do Pedido:</span>
            <span>${formatCurrencyBR(order.total_amount)}</span>
          </div>
          <div style="margin-top: 0.85rem; padding-top: 0.75rem; border-top: 1px dashed #cbd5e1;">
            <div style="font-size: 0.75rem; font-weight: 800; text-transform: uppercase; color: #334155; margin-bottom: 0.4rem;">Documentos Fiscais (NF & Boleto)</div>
            ${(order.nf_url || order.boleto_url)
              ? `<div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                   ${order.nf_number ? `<span style="font-size: 0.8rem; font-weight: 700; color: #0f172a;">Nº NF: ${escapeHtml(order.nf_number)}</span>` : ''}
                   ${order.nf_url ? `<a href="${escapeHtml(order.nf_url)}" download target="_blank" class="btn btn-sm" style="background: #16a34a; color: #fff; text-decoration: none; font-size: 0.76rem; font-weight: 700; padding: 0.35rem 0.75rem; border-radius: 6px;">Baixar Nota Fiscal (NF)</a>` : ''}
                   ${order.boleto_url ? `<a href="${escapeHtml(order.boleto_url)}" download target="_blank" class="btn btn-sm" style="background: #2563eb; color: #fff; text-decoration: none; font-size: 0.76rem; font-weight: 700; padding: 0.35rem 0.75rem; border-radius: 6px;">Baixar Boleto</a>` : ''}
                 </div>`
              : `<div style="font-size: 0.8rem; color: #64748b;">Nota Fiscal e Boleto ainda não anexados para este pedido.</div>`
            }
          </div>
        </div>
      </div>

      ${order.notes ? `
        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 1rem 1.15rem; margin-bottom: 1.5rem;">
          <h4 style="font-size: 0.8rem; font-weight: 800; text-transform: uppercase; color: #64748b; margin-bottom: 0.35rem;">Observações do Pedido</h4>
          <p style="font-size: 0.9rem; color: #0f172a; margin: 0;">${escapeHtml(order.notes)}</p>
        </div>
      ` : ''}

      <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 1.25rem;">
        <h3 style="font-size: 1rem; font-weight: 800; color: var(--text-primary); margin-bottom: 1rem;">Produtos Encomendados neste Pedido</h3>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Foto</th>
                <th>Código / SKU</th>
                <th>Produto</th>
                <th>Prazo de Produção</th>
                <th>Quantidade Encomendada</th>
                <th>Valor Unitário</th>
                <th>Subtotal do Item</th>
              </tr>
            </thead>
            <tbody>
              ${(order.items || []).map(it => {
                const img = it.product_image || '/images/logow2.png';
                return `
                  <tr>
                    <td>
                      <img src="${escapeHtml(img)}" alt="${escapeHtml(it.product_name)}" style="width: 52px; height: 52px; object-fit: cover; border-radius: 8px; border: 1px solid var(--border-color);">
                    </td>
                    <td style="font-family: monospace; font-weight: 700;">${escapeHtml(it.product_code || '-')}</td>
                    <td style="font-weight: 700; color: var(--text-primary);">${escapeHtml(it.product_name)}</td>
                    <td><span class="badge badge-secondary" style="font-size: 0.8rem;">${it.production_days || prodDays} dias (Pronto em ${readyDateStr})</span></td>
                    <td><span class="badge badge-primary" style="font-size: 0.85rem;">${it.tier_qty} peças</span></td>
                    <td style="font-weight: 600;">${formatCurrencyBR(it.unit_price)} / un</td>
                    <td style="font-weight: 800; color: var(--primary); font-size: 0.95rem;">${formatCurrencyBR(it.total_price)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  switchTab('page-store-order-detail');
}
window.openStoreOrderDetailPage = openStoreOrderDetailPage;

function closeStoreOrderDetailPage() {
  switchTab(storeOrderDetailReturnTab || 'tab-store-orders');
}
window.closeStoreOrderDetailPage = closeStoreOrderDetailPage;

async function loadAdminStoreOrders() {
  const container = document.getElementById('admin-store-orders-container');
  if (!container) return;

  container.innerHTML = '<div class="card" style="text-align: center; padding: 2rem;">Carregando fila de pedidos de produção...</div>';

  try {
    const res = await fetch('/api/store/orders');
    allAdminStoreOrders = await res.json();
    renderAdminStoreOrders();
  } catch (err) {
    container.innerHTML = '<div class="card" style="color: #ef4444; padding: 1.5rem;">Erro ao carregar pedidos da loja.</div>';
  }
}
window.loadAdminStoreOrders = loadAdminStoreOrders;

function renderAdminStoreOrders() {
  const container = document.getElementById('admin-store-orders-container');
  if (!container) return;

  const statusFilter = document.getElementById('filter-admin-store-orders-status')?.value || '';
  const list = statusFilter
    ? (allAdminStoreOrders || []).filter(o => o.status === statusFilter)
    : (allAdminStoreOrders || []);

  if (list.length === 0) {
    container.innerHTML = '<div class="card" style="text-align: center; padding: 2.5rem; color: var(--text-muted);">Nenhum pedido da loja encontrado para este filtro.</div>';
    return;
  }

  container.innerHTML = list.map(o => {
    const dateStr = formatServerDateTime(o.created_at);
    const isFlow = o.delivery_type === 'flow';
    const { prodDays, readyDateStr } = getOrderReadyDateText(o);
    const cardBg = '#ffffff';
    const cardBorder = '1px solid #e2e8f0';
    const cardLeftAccent = isFlow ? '5px solid #59338f' : '5px solid #334155';

    return `
      <div class="card" style="padding: 1.25rem 1.5rem; background: ${cardBg}; border: ${cardBorder}; border-left: ${cardLeftAccent}; border-radius: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.85rem; margin-bottom: 1rem; flex-wrap: wrap; gap: 1rem;">
          <div style="display: flex; flex-direction: column; align-items: flex-start; gap: 0.3rem;">
            ${getStoreDeliveryTypeBadge(isFlow)}
            <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
              <span style="font-family: monospace; font-weight: 800; font-size: 1.05rem; color: var(--primary);">${escapeHtml(o.code)}</span>
              <span style="font-weight: 700; color: var(--text-primary);">${o.branch_number ? `Sede Nº ${escapeHtml(o.branch_number)} - ` : ''}${escapeHtml(o.client_name || 'Cliente #' + o.client_id)}</span>
              <span style="font-size: 0.8rem; color: var(--text-muted);">${dateStr}</span>
              <span style="font-size: 0.78rem; color: #334155; background: #f8fafc; padding: 2px 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
                Prazo: <strong>${prodDays} dias</strong> • Pronto em: <strong style="color: var(--primary);">${readyDateStr}</strong>
              </span>
              <span style="font-size: 0.78rem; color: #59338f; background: #f5f3ff; padding: 2px 8px; border-radius: 6px; border: 1px solid #ddd6fe; font-weight: 700;">
                Faturamento: ${escapeHtml(o.payment_method || '30 DIAS BOLETO')}
              </span>
              ${(o.billing_name || o.billing_cnpj) ? `
              <span style="font-size: 0.78rem; color: #0f172a; background: #f1f5f9; padding: 2px 8px; border-radius: 6px; border: 1px solid #cbd5e1; font-weight: 700;">
                Faturar p/: ${escapeHtml(o.billing_name || '')} ${o.billing_cnpj ? '(' + escapeHtml(o.billing_cnpj) + ')' : ''}
              </span>` : ''}
            </div>
            <div style="font-size: 0.82rem; color: var(--text-muted);">
              E-mail: ${escapeHtml(o.client_email || '-')} | Contato: ${escapeHtml(o.client_phone || '-')}
            </div>
          </div>

          <div style="display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap;">
            ${getStoreOrderStatusBadge(o.status)}
            <button type="button" class="btn btn-secondary btn-sm" onclick="openStoreOrderDetailPage(${o.id}, 'tab-admin-store-orders')" style="background: #ffffff; font-weight: 700; border: 1px solid #94a3b8; color: #0f172a;">
              Resumo do Pedido
            </button>
          </div>
        </div>

        <div class="table-responsive" style="margin-bottom: 1rem;">
          <table>
            <thead>
              <tr>
                <th>Foto</th>
                <th>Código</th>
                <th>Produto para Produção</th>
                <th>Prazo</th>
                <th>Quantidade Solicitada</th>
                <th>Valor Unitário</th>
                <th>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${(o.items || []).map(it => {
                const thumbImg = it.product_image || '/images/logow2.png';
                return `
                  <tr>
                    <td><img src="${escapeHtml(thumbImg)}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color);"></td>
                    <td style="font-family: monospace; font-weight: 700;">${escapeHtml(it.product_code || '-')}</td>
                    <td style="font-weight: 700;">${escapeHtml(it.product_name)}</td>
                    <td><span class="badge badge-secondary">${it.production_days || prodDays} dias</span></td>
                    <td><span class="badge badge-primary">${it.tier_qty} pçs</span></td>
                    <td>${formatCurrencyBR(it.unit_price)}</td>
                    <td style="font-weight: 700;">${formatCurrencyBR(it.total_price)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; background: #f8fafc; padding: 0.85rem 1rem; border-radius: 8px; border: 1px solid var(--border-color);">
          <div style="font-size: 0.85rem; color: var(--text-secondary);">
            ${isFlow
              ? '<strong>Modalidade Flow:</strong> Ao concluir a produção e selecionar "Concluído (Enviar ao Estoque Flow)", o saldo de peças entrará automaticamente em "Meus Produtos" deste cliente.'
              : `<strong>Entregar em:</strong> ${escapeHtml(o.recipient_name)} — ${escapeHtml(o.dest_address)}, ${escapeHtml(o.dest_number)} (${escapeHtml(o.dest_city)}/${escapeHtml(o.dest_state)} - CEP ${escapeHtml(o.dest_cep)}) | Frete: ${escapeHtml(o.selected_carrier)} (${formatCurrencyBR(o.freight_price)})`}
            ${o.notes ? `<div style="margin-top: 0.3rem; color: var(--text-primary);"><strong>Obs. do Cliente:</strong> ${escapeHtml(o.notes)}</div>` : ''}
          </div>

          <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
            <strong style="font-size: 1.05rem; color: var(--primary);">Total: ${formatCurrencyBR(o.total_amount)}</strong>
            <select onchange="updateAdminStoreOrderStatus(${o.id}, this.value)" style="padding: 0.45rem 0.75rem; border: 1px solid ${o.status === 'em_aberto' ? '#f59e0b' : 'var(--border-color)'}; border-radius: 6px; font-size: 0.84rem; font-weight: 700; background: #fff; color: ${o.status === 'em_aberto' ? '#d97706' : '#0f172a'};">
              <option value="aguardando_aprovacao_mae" ${o.status === 'aguardando_aprovacao_mae' ? 'selected' : ''}>Aguard. Aprovação Matriz</option>
              <option value="recusado_matriz" ${o.status === 'recusado_matriz' ? 'selected' : ''}>Recusado pela Matriz</option>
              <option value="em_aberto" ${o.status === 'em_aberto' ? 'selected' : ''}>0. Em Aberto (Aprovado Matriz / Aguard. Admin)</option>
              <option value="aguardando_producao" ${o.status === 'aguardando_producao' ? 'selected' : ''}>1. Aguardando Produção (Aprova p/ Carteira)</option>
              <option value="em_producao" ${o.status === 'em_producao' ? 'selected' : ''}>2. Em Produção</option>
              <option value="produzido_estoque_flow" ${o.status === 'produzido_estoque_flow' ? 'selected' : ''}>3. Concluído (Enviar ao Estoque Flow)</option>
              <option value="enviado" ${o.status === 'enviado' ? 'selected' : ''}>4. Concluído (Enviado ao Cliente)</option>
              <option value="cancelado" ${o.status === 'cancelado' ? 'selected' : ''}>Cancelado</option>
            </select>
          </div>
        </div>
      </div>
    `;
  }).join('');
}
window.renderAdminStoreOrders = renderAdminStoreOrders;

async function updateAdminStoreOrderStatus(orderId, newStatus) {
  try {
    const res = await fetch(`/api/store/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar status.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    await loadAdminStoreOrders();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
    if (data.synced_to_flow && typeof loadProducts === 'function') {
      loadProducts();
    }
  } catch (err) {
    alert(err.message);
  }
}
window.updateAdminStoreOrderStatus = updateAdminStoreOrderStatus;

// --------------------------------------------------------------------------
// 5.5 FATURAMENTO — COMPRAS DA LOJA VIRTUAL (CLIENTE E ADMIN)
// --------------------------------------------------------------------------

async function loadStoreBilling() {
  const tbody = document.getElementById('store-billing-tbody');
  if (!tbody) return;

  tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 2rem; color: var(--text-muted);">Carregando faturamento da loja...</td></tr>';

  try {
    const res = await fetch('/api/store/orders');
    const orders = await res.json();
    allStoreBillingOrders = Array.isArray(orders) ? orders : [];

    // Popular filtro de condições de faturamento
    const methodSelect = document.getElementById('filter-store-billing-method');
    if (methodSelect) {
      const currentVal = methodSelect.value;
      const uniqueMethods = [...new Set(allStoreBillingOrders.map(o => o.payment_method || '30 DIAS BOLETO').filter(Boolean))];
      methodSelect.innerHTML = '<option value="">Todas as condições</option>' +
        uniqueMethods.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
      methodSelect.value = currentVal;
    }

    renderStoreBilling();
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 1.5rem; color: #ef4444;">Erro ao carregar faturamento da loja.</td></tr>';
  }
}
window.loadStoreBilling = loadStoreBilling;

function clearStoreBillingFilters() {
  const st = document.getElementById('filter-store-billing-status');
  const mt = document.getElementById('filter-store-billing-method');
  if (st) st.value = '';
  if (mt) mt.value = '';
  renderStoreBilling();
}
window.clearStoreBillingFilters = clearStoreBillingFilters;

function renderStoreBilling() {
  const tbody = document.getElementById('store-billing-tbody');
  if (!tbody) return;

  const isAdmin = currentRole === 'admin';
  const thClient = document.getElementById('th-store-billing-client');
  if (thClient) {
    if (isAdmin) thClient.classList.remove('hidden');
    else thClient.classList.add('hidden');
  }

  const activeOrders = (allStoreBillingOrders || []).filter(o => o.status !== 'cancelado');

  // Atualizar KPIs
  let openSum = 0;
  let paidSum = 0;
  activeOrders.forEach(o => {
    const val = parseFloat(o.total_amount) || 0;
    if (o.payment_status === 'pago') paidSum += val;
    else openSum += val;
  });

  const openEl = document.getElementById('store-billing-open-total');
  const paidEl = document.getElementById('store-billing-paid-total');
  const allEl = document.getElementById('store-billing-all-total');
  if (openEl) openEl.textContent = formatCurrencyBR(openSum);
  if (paidEl) paidEl.textContent = formatCurrencyBR(paidSum);
  if (allEl) allEl.textContent = formatCurrencyBR(openSum + paidSum);

  // Filtros
  const statusFilter = document.getElementById('filter-store-billing-status')?.value || '';
  const methodFilter = document.getElementById('filter-store-billing-method')?.value || '';

  let filtered = [...activeOrders];
  if (statusFilter) {
    filtered = filtered.filter(o => (o.payment_status || 'em_aberto') === statusFilter);
  }
  if (methodFilter) {
    filtered = filtered.filter(o => (o.payment_method || '30 DIAS BOLETO') === methodFilter);
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${isAdmin ? 9 : 8}" style="text-align: center; padding: 2.25rem; color: var(--text-muted);">Nenhum pedido faturado encontrado para os filtros selecionados.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(o => {
    const dateStr = formatServerDate(o.created_at);
    const isFlow = o.delivery_type === 'flow';
    const isPaid = o.payment_status === 'pago';
    const methodLabel = o.payment_method || '30 DIAS BOLETO';
    const itemsSummary = (o.items || []).map(it => `${it.product_name} (${it.tier_qty} pçs)`).join(', ');

    return `
      <tr>
        <td style="font-family: monospace; font-weight: 800; color: var(--primary);">${escapeHtml(o.code)}</td>
        <td>${dateStr}</td>
        ${isAdmin ? `<td style="font-weight: 700;">${escapeHtml(o.client_name || 'Cliente #' + o.client_id)}</td>` : ''}
        <td style="max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(itemsSummary)}">${escapeHtml(itemsSummary || '-')}</td>
        <td>
          <span style="display: inline-flex; align-items: center; background: #f5f3ff; color: #59338f; border: 1px solid #ddd6fe; font-weight: 700; font-size: 0.76rem; padding: 3px 8px; border-radius: 6px;">
            ${escapeHtml(methodLabel)}
          </span>
        </td>
        <td>${getStoreDeliveryTypeBadge(isFlow)}</td>
        <td style="font-weight: 800; color: var(--text-primary);">${formatCurrencyBR(o.total_amount)}</td>
        <td>
          ${isPaid
            ? '<span style="color: #16a34a; font-weight: 700; font-size: 0.84rem;">Quitado</span>'
            : '<span style="color: #d97706; font-weight: 700; font-size: 0.84rem;">Em aberto</span>'}
        </td>
        <td style="text-align: right;">
          <div style="display: flex; justify-content: flex-end; gap: 0.45rem; align-items: center;">
            ${isAdmin
              ? (isPaid
                  ? `<button type="button" class="btn btn-secondary btn-sm" onclick="toggleStoreOrderPaymentStatus(${o.id}, 'em_aberto')" style="font-size: 0.76rem; padding: 0.3rem 0.65rem;">Reabrir</button>`
                  : `<button type="button" class="btn btn-primary btn-sm" onclick="toggleStoreOrderPaymentStatus(${o.id}, 'pago')" style="background: #16a34a; border-color: #16a34a; font-size: 0.76rem; padding: 0.3rem 0.65rem;">Dar Baixa</button>`)
              : ''}
            <button type="button" class="btn btn-secondary btn-sm" onclick="openStoreOrderDetailPage(${o.id}, 'tab-store-billing')" style="font-size: 0.76rem; padding: 0.3rem 0.65rem;">
              Resumo do Pedido
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}
window.renderStoreBilling = renderStoreBilling;

async function toggleStoreOrderPaymentStatus(orderId, nextStatus) {
  try {
    const res = await fetch(`/api/store/orders/${orderId}/payment-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payment_status: nextStatus })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao atualizar status financeiro.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    await loadBillingData();
    if (activeManagingClientId) {
      await loadClientBilling(activeManagingClientId);
    }
    if (typeof loadClients === 'function') {
      await loadClients();
    }
  } catch (err) {
    alert(err.message);
  }
}
window.toggleStoreOrderPaymentStatus = toggleStoreOrderPaymentStatus;

// --------------------------------------------------------------------------
// 6. ABA LOJA & CONFIGURAÇÕES GERAIS (ADMIN)
// --------------------------------------------------------------------------

async function loadAdminStoreOverview() {
  const tbody = document.getElementById('admin-store-overview-tbody');
  const filterSelect = document.getElementById('filter-admin-store-products-client');
  if (!tbody) return;

  try {
    const res = await fetch('/api/store/overview');
    const rows = await res.json();

    if (filterSelect) {
      const currentVal = filterSelect.value;
      filterSelect.innerHTML = '<option value="">Todos os Clientes</option>' +
        (rows || []).map(r => `<option value="${r.client_id}">${escapeHtml(r.client_name)}</option>`).join('');
      filterSelect.value = currentVal;
    }

    if (!rows || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 1.5rem; color: var(--text-muted);">Nenhum cliente cadastrado.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(r => `
      <tr>
        <td style="font-weight: 700;">${escapeHtml(r.client_name)}</td>
        <td>${escapeHtml(r.client_email)}</td>
        <td>
          ${r.is_enabled
            ? '<span class="badge badge-success">Loja Ativa</span>'
            : '<span class="badge badge-secondary">Inativa</span>'}
        </td>
        <td><strong>${r.products_count || 0}</strong> produtos</td>
        <td><strong>${r.orders_count || 0}</strong> pedidos</td>
        <td style="font-weight: 700; color: var(--primary);">${formatCurrencyBR(r.total_revenue)}</td>
        <td>
          <div style="display: flex; gap: 0.4rem;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="openClientDetailStoreTab(${r.client_id})">Gerenciar Loja</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="openNewStoreProductGlobal(${r.client_id})">+ Produto</button>
          </div>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
  }
}
window.loadAdminStoreOverview = loadAdminStoreOverview;

async function openClientDetailStoreTab(clientId) {
  await openClientDetailPage(clientId);
  switchClientDetailTab('store');
}
window.openClientDetailStoreTab = openClientDetailStoreTab;

async function loadAdminAllStoreProducts() {
  const tbody = document.getElementById('admin-all-store-products-tbody');
  if (!tbody) return;

  const clientId = document.getElementById('filter-admin-store-products-client')?.value || '';
  const url = clientId ? `/api/store/products?client_id=${clientId}` : '/api/store/products';

  try {
    const res = await fetch(url);
    const prods = await res.json();
    allAdminStoreProducts = prods || [];

    if (!prods || prods.length === 0) {
      tbody.innerHTML = '<tr><td colspan="12" style="text-align: center; padding: 2rem; color: var(--text-muted);">Nenhum produto cadastrado nas lojas.</td></tr>';
      return;
    }

    tbody.innerHTML = prods.map(p => {
      const img = (p.images && p.images[0]) || p.image_url || '/images/logow2.png';
      return `
        <tr>
          <td><img src="${escapeHtml(img)}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color);"></td>
          <td style="font-weight: 600;">${escapeHtml(p.client_name || '-')}</td>
          <td style="font-family: monospace; font-weight: 700;">${escapeHtml(p.code)}</td>
          <td style="font-weight: 700;">${escapeHtml(p.name)}</td>
          <td><span class="badge badge-secondary" style="font-size: 0.76rem;">${p.production_days || 7} dias</span></td>
          <td>${formatCurrencyBR(p.price_20)}</td>
          <td>${formatCurrencyBR(p.price_50)}</td>
          <td>${formatCurrencyBR(p.price_100)}</td>
          <td>${formatCurrencyBR(p.price_200)}</td>
          <td>${formatCurrencyBR(p.price_500)}</td>
          <td>${formatCurrencyBR(p.price_1000)}</td>
          <td>
            <div style="display: flex; gap: 0.4rem;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="openEditStoreProduct(${p.id}, 'tab-admin-store-settings')">Editar</button>
              <button type="button" class="btn btn-secondary btn-sm" style="color: #ef4444; border-color: #fecaca;" onclick="deleteStoreProduct(${p.id})">Excluir</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
  }
}
window.loadAdminAllStoreProducts = loadAdminAllStoreProducts;

// --------------------------------------------------------------------------
// 7. HIERARQUIA CONTA MÃE & SEDES FILHAS, MULTI-CNPJ ("FATURAR PARA") E APROVAÇÃO DE COMPRAS
// --------------------------------------------------------------------------

let allMotherBranchesList = [];
let allMotherApprovalOrders = [];
window.allMotherApprovalOrders = allMotherApprovalOrders;
let branchFormReturnTab = 'tab-mother-branches';

async function loadNetworkBillingOptions(selectId) {
  const selectEl = document.getElementById(selectId);
  if (!selectEl) return;

  try {
    let url = '/api/clients/network/billing-options';
    if (currentRole === 'admin' && typeof activeManagingClientId !== 'undefined' && activeManagingClientId) {
      url += `?client_id=${activeManagingClientId}`;
    }
    const res = await fetch(url);
    if (!res.ok) return;
    const options = await res.json();

    if (!Array.isArray(options) || options.length === 0) {
      selectEl.innerHTML = `<option value="${currentAuthUser?.id || ''}" data-cnpj="${escapeHtml(currentAuthUser?.cnpj || '')}" data-name="${escapeHtml(currentAuthUser?.name || '')}">${escapeHtml(currentAuthUser?.name || 'Minha Conta')} ${currentAuthUser?.cnpj ? '— CNPJ: ' + escapeHtml(currentAuthUser.cnpj) : ''}</option>`;
      handleStoreBillingOptionChange();
      return;
    }

    const myId = (currentRole === 'admin' && typeof activeManagingClientId !== 'undefined' && activeManagingClientId) ? Number(activeManagingClientId) : Number(currentAuthUser?.id);
    selectEl.innerHTML = options.map(opt => {
      const prefix = opt.is_mother
        ? '[MATRIZ]'
        : (opt.branch_number ? `[SEDE Nº ${opt.branch_number}]` : '[SEDE]');
      const cnpjText = opt.cnpj ? ` — CNPJ: ${opt.cnpj}` : ' (Sem CNPJ informado)';
      const isSelected = Number(opt.id) === myId ? 'selected' : '';
      return `<option value="${opt.id}" data-cnpj="${escapeHtml(opt.cnpj || '')}" data-name="${escapeHtml(opt.name || '')}" ${isSelected}>${escapeHtml(prefix)} ${escapeHtml(opt.name)}${escapeHtml(cnpjText)}</option>`;
    }).join('');

    handleStoreBillingOptionChange();
  } catch (err) {
    console.error('Erro ao carregar CNPJs da rede para faturamento:', err);
  }
}
window.loadNetworkBillingOptions = loadNetworkBillingOptions;

function handleStoreBillingOptionChange() {
  const selectEl = document.getElementById('store-checkout-billing-select');
  const labelEl = document.getElementById('store-checkout-billing-target-label');
  if (!selectEl || !labelEl) return;

  const opt = selectEl.options[selectEl.selectedIndex];
  if (!opt) {
    labelEl.textContent = '-';
    return;
  }
  const bName = opt.getAttribute('data-name') || opt.textContent || '-';
  const bCnpj = opt.getAttribute('data-cnpj') || '';
  labelEl.textContent = bCnpj ? `${bName} (${bCnpj})` : bName;
}
window.handleStoreBillingOptionChange = handleStoreBillingOptionChange;

function renderBranchBudgetCellHtml(b) {
  const hasLimit = b.store_budget_limit !== null && b.store_budget_limit !== undefined;
  const used = parseFloat(b.store_budget_used) || 0;
  if (!hasLimit) {
    return `
      <div style="font-size: 0.74rem; color: #64748b; font-weight: 600;">Sem verba definida</div>
      <div style="font-size: 0.68rem; color: #94a3b8;">Aprovação manual da Matriz</div>
    `;
  }
  const limit = parseFloat(b.store_budget_limit) || 0;
  const remaining = Math.max(0, limit - used);
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const barColor = remaining <= 0 ? '#dc2626' : (pct >= 80 ? '#d97706' : '#16a34a');
  const remColor = remaining <= 0 ? '#dc2626' : '#15803d';

  return `
    <div style="min-width: 145px;">
      <div style="font-size: 0.78rem; font-weight: 800; color: ${remColor};">
        Saldo: ${formatCurrencyBR(remaining)}
      </div>
      <div style="font-size: 0.69rem; color: #64748b; margin-top: 1px;">
        ${formatCurrencyBR(used)} / ${formatCurrencyBR(limit)}
      </div>
      <div style="height: 5px; width: 100%; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-top: 4px;">
        <div style="height: 100%; width: ${pct}%; background: ${barColor};"></div>
      </div>
    </div>
  `;
}

async function loadMotherBranches() {
  const tbody = document.getElementById('mother-branches-tbody');
  if (!tbody) return;

  tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 2rem; color: var(--text-muted);">Carregando sedes e cooperativas vinculadas...</td></tr>';

  try {
    const res = await fetch('/api/clients/branches/list');
    const data = await res.json();
    allMotherBranchesList = Array.isArray(data) ? data : [];
    renderMotherBranchesTable();
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 1.5rem; color: #dc2626;">Erro ao carregar sedes filhas.</td></tr>';
  }
}
window.loadMotherBranches = loadMotherBranches;

function renderMotherBranchesTable() {
  const tbody = document.getElementById('mother-branches-tbody');
  const countEl = document.getElementById('mother-branches-count');
  if (!tbody) return;

  const searchInput = document.getElementById('search-mother-branches') || document.getElementById('filter-mother-branches-search');
  const searchQ = (searchInput?.value || '').trim().toLowerCase();
  const filtered = allMotherBranchesList.filter(b => {
    if (!searchQ) return true;
    const str = `${b.branch_number || ''} ${b.name || ''} ${b.cnpj_cpf || b.cnpj || ''} ${b.email || ''} ${b.city || ''} ${b.state || ''}`.toLowerCase();
    return str.includes(searchQ);
  });

  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'sede cadastrada' : 'sedes cadastradas'}`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 2.25rem; color: var(--text-muted);">Nenhuma sede / usuário filho encontrado. Clique em "Cadastrar Nova Sede (Filho)" para criar o primeiro acesso.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(b => {
    const canFlow = Number(b.can_access_flow) !== 0;
    const canStore = Number(b.can_access_store) !== 0;
    const modulesText = [
      canFlow ? '<span style="color: #59338f; font-weight: 800; font-size: 0.78rem;">FLOW</span>' : '',
      canStore ? '<span style="color: #2563eb; font-weight: 800; font-size: 0.78rem;">LOJA</span>' : ''
    ].filter(Boolean).join(' + ') || '<span style="color: #94a3b8;">Nenhum</span>';

    const addrLine = b.address
      ? `${escapeHtml(b.address)}, ${escapeHtml(b.address_number || 'S/N')} — ${escapeHtml(b.city || '')}/${escapeHtml(b.state || '')} (CEP: ${escapeHtml(b.cep || '-')})`
      : '<span style="color: var(--text-muted);">Endereço não informado</span>';

    const statusBadge = b.status === 'inactive'
      ? '<span style="color: #dc2626; font-weight: 700; font-size: 0.78rem;">Inativo</span>'
      : '<span style="color: #16a34a; font-weight: 700; font-size: 0.78rem;">Ativo</span>';

    return `
      <tr>
        <td style="font-family: monospace; font-weight: 800; color: var(--primary);">${b.branch_number ? 'Nº ' + escapeHtml(b.branch_number) : '-'}</td>
        <td>
          <div style="font-weight: 700; color: var(--text-primary);">${escapeHtml(b.name)}</div>
          ${b.phone ? `<div style="font-size: 0.76rem; color: var(--text-muted);">${escapeHtml(b.phone)}</div>` : ''}
        </td>
        <td style="font-family: monospace; font-weight: 600;">${escapeHtml(b.cnpj_cpf || b.cnpj || '-')}</td>
        <td style="font-size: 0.8rem; max-width: 260px;">${addrLine}</td>
        <td>${escapeHtml(b.email)}</td>
        <td>${modulesText}</td>
        <td>${renderBranchBudgetCellHtml(b)}</td>
        <td>${statusBadge}</td>
        <td style="text-align: right;">
          <div style="display: flex; gap: 0.4rem; justify-content: flex-end;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="openBranchFormPage(${b.id}, 'tab-mother-branches')">Editar</button>
            <button type="button" class="btn btn-secondary btn-sm" style="color: #dc2626; border-color: #fecaca;" onclick="deleteBranchAccount(${b.id}, '${escapeHtml(b.name)}')">Excluir</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}
window.renderMotherBranchesTable = renderMotherBranchesTable;

async function loadAdminClientBranches(parentClientId) {
  const tbody = document.getElementById('admin-client-branches-tbody');
  if (!tbody || !parentClientId) return;

  tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 1.5rem; color: var(--text-muted);">Carregando sedes vinculadas...</td></tr>';

  try {
    const res = await fetch(`/api/clients/branches/list?parent_id=${parentClientId}`);
    const list = await res.json();
    allMotherBranchesList = Array.isArray(list) ? list : [];

    if (allMotherBranchesList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 2rem; color: var(--text-muted);">Este cliente não possui sedes/usuários filhos vinculados.</td></tr>';
      return;
    }

    tbody.innerHTML = allMotherBranchesList.map(b => {
      const canFlow = Number(b.can_access_flow) !== 0;
      const canStore = Number(b.can_access_store) !== 0;
      const modulesText = [
        canFlow ? '<span style="color: #59338f; font-weight: 800; font-size: 0.78rem;">FLOW</span>' : '',
        canStore ? '<span style="color: #2563eb; font-weight: 800; font-size: 0.78rem;">LOJA</span>' : ''
      ].filter(Boolean).join(' + ');

      const addrLine = b.address
        ? `${escapeHtml(b.address)}, ${escapeHtml(b.address_number || 'S/N')} — ${escapeHtml(b.city || '')}/${escapeHtml(b.state || '')}`
        : '-';

      const statusBadge = b.status === 'inactive'
        ? '<span style="color: #dc2626; font-weight: 700; font-size: 0.78rem;">Inativo</span>'
        : '<span style="color: #16a34a; font-weight: 700; font-size: 0.78rem;">Ativo</span>';

      return `
        <tr>
          <td style="font-family: monospace; font-weight: 800; color: var(--primary);">${b.branch_number ? 'Nº ' + escapeHtml(b.branch_number) : '-'}</td>
          <td style="font-weight: 700;">${escapeHtml(b.name)}</td>
          <td style="font-family: monospace;">${escapeHtml(b.cnpj_cpf || b.cnpj || '-')}</td>
          <td style="font-size: 0.8rem;">${addrLine}</td>
          <td>${escapeHtml(b.email)}</td>
          <td>${modulesText}</td>
          <td>${renderBranchBudgetCellHtml(b)}</td>
          <td>${statusBadge}</td>
          <td style="text-align: right;">
            <div style="display: flex; gap: 0.4rem; justify-content: flex-end;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="openBranchFormPage(${b.id}, 'page-client-detail')">Editar</button>
              <button type="button" class="btn btn-secondary btn-sm" style="color: #dc2626; border-color: #fecaca;" onclick="deleteBranchAccount(${b.id}, '${escapeHtml(b.name)}')">Excluir</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 1.5rem; color: #dc2626;">Erro ao carregar sedes do cliente.</td></tr>';
  }
}
window.loadAdminClientBranches = loadAdminClientBranches;

function openBranchFormPage(branchId = null, returnTab = 'tab-mother-branches') {
  branchFormReturnTab = returnTab;
  const backLabel = document.getElementById('branch-form-back-label');
  if (backLabel) {
    backLabel.textContent = returnTab === 'page-client-detail'
      ? 'Voltar para Gerenciar Cliente'
      : 'Voltar para Minhas Sedes';
  }

  const form = document.getElementById('form-branch') || document.getElementById('form-branch-account');
  if (form) form.reset();

  const idInput = document.getElementById('branch-form-id');
  if (idInput) idInput.value = branchId ? String(branchId) : '';

  const parentId = returnTab === 'page-client-detail' ? activeManagingClientId : (currentAuthUser?.id || '');
  const parentInput = document.getElementById('branch-form-parent-id');
  if (parentInput) parentInput.value = parentId ? String(parentId) : '';

  const titleEl = document.getElementById('branch-form-title') || document.getElementById('branch-form-page-title');
  const pwdReqEl = document.getElementById('branch-pwd-req-label');
  const pwdInput = document.getElementById('branch-form-password');
  const statusSelect = document.getElementById('branch-form-status');

  const budgetInput = document.getElementById('branch-form-store-budget');
  const budgetPanel = document.getElementById('branch-budget-usage-panel');
  const dispLimit = document.getElementById('branch-budget-display-limit');
  const dispUsed = document.getElementById('branch-budget-display-used');
  const dispRem = document.getElementById('branch-budget-display-remaining');

  if (branchId) {
    const branch = allMotherBranchesList.find(b => Number(b.id) === Number(branchId));
    if (!branch) {
      alert('Sede não encontrada.');
      return;
    }
    if (titleEl) titleEl.textContent = `Editar Sede: ${branch.name}`;
    if (pwdReqEl) pwdReqEl.textContent = '(Deixe em branco para manter a atual)';
    if (pwdInput) pwdInput.required = false;
    if (statusSelect) statusSelect.value = branch.status || 'active';

    document.getElementById('branch-form-number').value = branch.branch_number || '';
    document.getElementById('branch-form-name').value = branch.name || '';
    document.getElementById('branch-form-cnpj').value = branch.cnpj_cpf || branch.cnpj || '';
    document.getElementById('branch-form-phone').value = branch.phone || '';
    document.getElementById('branch-form-email').value = branch.email || '';
    document.getElementById('branch-form-password').value = '';
    document.getElementById('branch-form-access-flow').checked = Number(branch.can_access_flow) !== 0;
    document.getElementById('branch-form-access-store').checked = Number(branch.can_access_store) !== 0;
    document.getElementById('branch-form-cep').value = branch.cep || '';
    document.getElementById('branch-form-address').value = branch.address || '';
    document.getElementById('branch-form-addr-number').value = branch.address_number || '';
    document.getElementById('branch-form-complement').value = branch.complement || '';
    document.getElementById('branch-form-neighborhood').value = branch.neighborhood || '';
    document.getElementById('branch-form-city').value = branch.city || '';
    document.getElementById('branch-form-state').value = branch.state || '';

    const hasBudget = branch.store_budget_limit !== null && branch.store_budget_limit !== undefined;
    if (budgetInput) budgetInput.value = hasBudget ? Number(branch.store_budget_limit).toFixed(2) : '';
    if (budgetPanel) {
      budgetPanel.classList.remove('hidden');
      const usedVal = parseFloat(branch.store_budget_used) || 0;
      const limitVal = hasBudget ? parseFloat(branch.store_budget_limit) || 0 : null;
      const remVal = hasBudget ? Math.max(0, limitVal - usedVal) : null;
      if (dispLimit) dispLimit.textContent = hasBudget ? formatCurrencyBR(limitVal) : 'Sem limite';
      if (dispUsed) dispUsed.textContent = formatCurrencyBR(usedVal);
      if (dispRem) {
        dispRem.textContent = hasBudget ? formatCurrencyBR(remVal) : 'Manual';
        dispRem.style.color = hasBudget ? (remVal <= 0 ? '#dc2626' : '#16a34a') : '#64748b';
      }
    }
  } else {
    if (titleEl) titleEl.textContent = 'Cadastrar Nova Sede (Usuário Filho)';
    if (pwdReqEl) pwdReqEl.textContent = '*';
    if (pwdInput) pwdInput.required = true;
    if (statusSelect) statusSelect.value = 'active';
    document.getElementById('branch-form-access-flow').checked = true;
    document.getElementById('branch-form-access-store').checked = true;
    if (budgetInput) budgetInput.value = '';
    if (budgetPanel) budgetPanel.classList.add('hidden');
  }

  switchTab('page-branch-form');
}
window.openBranchFormPage = openBranchFormPage;

function closeBranchFormPage() {
  if (branchFormReturnTab === 'page-client-detail' && activeManagingClientId) {
    switchTab('page-client-detail');
    loadAdminClientBranches(activeManagingClientId);
  } else {
    switchTab('tab-mother-branches');
  }
}
window.closeBranchFormPage = closeBranchFormPage;

async function lookupBranchCep(rawCep) {
  const digits = String(rawCep || '').replace(/\D/g, '');
  if (digits.length !== 8) return;

  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    const data = await res.json();
    if (data && !data.erro) {
      if (data.logradouro) document.getElementById('branch-form-address').value = data.logradouro;
      if (data.bairro) document.getElementById('branch-form-neighborhood').value = data.bairro;
      if (data.localidade) document.getElementById('branch-form-city').value = data.localidade;
      if (data.uf) document.getElementById('branch-form-state').value = data.uf;
    }
  } catch (err) {
    console.warn('Falha ao consultar CEP:', err);
  }
}
window.lookupBranchCep = lookupBranchCep;

async function submitBranchForm(event) {
  event.preventDefault();

  const branchId = document.getElementById('branch-form-id').value;
  const parentClientId = document.getElementById('branch-form-parent-id').value;
  const canFlow = document.getElementById('branch-form-access-flow').checked;
  const canStore = document.getElementById('branch-form-access-store').checked;

  if (!canFlow && !canStore) {
    alert('Selecione pelo menos um módulo liberado (FLOW ou LOJA VIRTUAL) para o usuário filho.');
    return;
  }

  const cnpjVal = document.getElementById('branch-form-cnpj').value.trim();
  const rawBudgetVal = document.getElementById('branch-form-store-budget')?.value?.trim() ?? '';
  const payload = {
    parent_client_id: parentClientId ? Number(parentClientId) : undefined,
    branch_number: document.getElementById('branch-form-number').value.trim(),
    name: document.getElementById('branch-form-name').value.trim(),
    cnpj: cnpjVal,
    cnpj_cpf: cnpjVal,
    phone: document.getElementById('branch-form-phone').value.trim(),
    email: document.getElementById('branch-form-email').value.trim(),
    password: document.getElementById('branch-form-password').value,
    status: document.getElementById('branch-form-status')?.value || 'active',
    can_access_flow: canFlow,
    can_access_store: canStore,
    store_budget_limit: rawBudgetVal === '' ? null : rawBudgetVal,
    cep: document.getElementById('branch-form-cep').value.trim(),
    address: document.getElementById('branch-form-address').value.trim(),
    address_number: document.getElementById('branch-form-addr-number').value.trim(),
    complement: document.getElementById('branch-form-complement').value.trim(),
    neighborhood: document.getElementById('branch-form-neighborhood').value.trim(),
    city: document.getElementById('branch-form-city').value.trim(),
    state: document.getElementById('branch-form-state').value.trim().toUpperCase()
  };

  try {
    const url = branchId ? `/api/clients/branches/${branchId}` : '/api/clients/branches';
    const method = branchId ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar sede.');

    if (typeof showToast === 'function') showToast(data.message || 'Sede salva com sucesso!', 'success');
    if (branchFormReturnTab !== 'page-client-detail') {
      loadMotherBranches();
    }
    closeBranchFormPage();
  } catch (err) {
    alert(err.message);
  }
}
window.submitBranchForm = submitBranchForm;

async function resetCurrentBranchBudget() {
  const branchId = document.getElementById('branch-form-id')?.value;
  if (!branchId) return;

  const rawBudgetVal = document.getElementById('branch-form-store-budget')?.value?.trim() ?? '';
  const msg = rawBudgetVal !== ''
    ? `Deseja zerar o consumo atual desta sede e renovar o saldo disponível para R$ ${parseFloat(rawBudgetVal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}?`
    : 'Deseja zerar o contador de consumo acumulado desta sede? (Os pedidos antigos continuam salvos no histórico.)';

  if (!confirm(msg)) return;

  const btn = document.getElementById('btn-reset-branch-budget');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Renovando...';
  }

  try {
    const res = await fetch(`/api/clients/branches/${branchId}/reset-budget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_budget_limit: rawBudgetVal === '' ? null : rawBudgetVal })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao renovar verba.');

    showToast(data.message || 'Consumo zerado e verba renovada!', 'success');

    const dispLimit = document.getElementById('branch-budget-display-limit');
    const dispUsed = document.getElementById('branch-budget-display-used');
    const dispRem = document.getElementById('branch-budget-display-remaining');
    const hasBudget = rawBudgetVal !== '';
    const limitVal = hasBudget ? parseFloat(rawBudgetVal) || 0 : null;
    if (dispLimit) dispLimit.textContent = hasBudget ? formatCurrencyBR(limitVal) : 'Sem limite';
    if (dispUsed) dispUsed.textContent = formatCurrencyBR(0);
    if (dispRem) {
      dispRem.textContent = hasBudget ? formatCurrencyBR(limitVal) : 'Manual';
      dispRem.style.color = hasBudget ? '#16a34a' : '#64748b';
    }

    if (branchFormReturnTab === 'page-client-detail' && activeManagingClientId) {
      loadAdminClientBranches(activeManagingClientId);
    } else {
      loadMotherBranches();
    }
  } catch (err) {
    alert(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Zerar Consumo / Renovar Verba';
    }
  }
}
window.resetCurrentBranchBudget = resetCurrentBranchBudget;

async function deleteBranchAccount(branchId, branchName) {
  if (!confirm(`Deseja realmente excluir ou desativar a sede "${branchName}"?`)) return;

  try {
    const res = await fetch(`/api/clients/branches/${branchId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao remover sede.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    if (branchFormReturnTab === 'page-client-detail' && activeManagingClientId) {
      loadAdminClientBranches(activeManagingClientId);
    } else {
      loadMotherBranches();
    }
  } catch (err) {
    alert(err.message);
  }
}
window.deleteBranchAccount = deleteBranchAccount;

async function loadMotherApprovals() {
  const container = document.getElementById('mother-approvals-list');
  if (!container) return;

  container.innerHTML = '<div class="card" style="text-align: center; padding: 2rem; color: var(--text-muted);">Carregando pedidos das sedes...</div>';

  try {
    const res = await fetch('/api/store/orders');
    const orders = await res.json();
    allMotherApprovalOrders = Array.isArray(orders) ? orders : [];
    window.allMotherApprovalOrders = allMotherApprovalOrders;

    refreshMotherApprovalsBadge();
    renderMotherApprovalsList();
  } catch (err) {
    container.innerHTML = '<div class="card" style="padding: 1.5rem; color: #dc2626;">Erro ao carregar pedidos para aprovação.</div>';
  }
}
window.loadMotherApprovals = loadMotherApprovals;

async function refreshMotherApprovalsBadge() {
  if (typeof refreshSystemNotifications === 'function') {
    await refreshSystemNotifications();
  }
}
window.refreshMotherApprovalsBadge = refreshMotherApprovalsBadge;

function setNavAlertBadge(badgeId, countId, countValue) {
  const badgeEl = document.getElementById(badgeId);
  const countEl = document.getElementById(countId);
  const num = Number(countValue) || 0;
  if (!badgeEl) return;

  if (num > 0) {
    if (countEl) countEl.textContent = String(num);
    else badgeEl.textContent = String(num);
    badgeEl.classList.remove('hidden');
  } else {
    badgeEl.classList.add('hidden');
  }
}

let latestClientBillingDocKeys = [];
let latestClientNfDocKeys = [];

function getSeenStorageKey(type) {
  const uid = currentAuthUser && currentAuthUser.id ? currentAuthUser.id : 'default';
  return `pf_seen_${type}_docs_${uid}`;
}

function getSeenDocSet(type) {
  try {
    const raw = localStorage.getItem(getSeenStorageKey(type));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) {
    return new Set();
  }
}

function markClientDocsAsSeen(type, keysArray) {
  try {
    const set = getSeenDocSet(type);
    (keysArray || []).forEach(k => set.add(k));
    localStorage.setItem(getSeenStorageKey(type), JSON.stringify([...set]));
  } catch (_) {}
}

async function refreshSystemNotifications() {
  try {
    const res = await fetch('/api/billing/notifications-summary');
    if (!res.ok) return;
    const data = await res.json();

    const isAdmin = currentRole === 'admin';
    const adm = data.admin || {};
    const cli = data.client || {};
    const isChildBranch = Boolean(currentAuthUser && currentAuthUser.parent_client_id);

    const notifications = [];

    if (isAdmin) {
      // Limpar badges exclusivos de cliente
      setNavAlertBadge('nav-badge-client-store-orders', 'nav-badge-client-store-orders-count', 0);
      setNavAlertBadge('badge-mother-approvals', 'badge-mother-approvals-count', 0);
      setNavAlertBadge('nav-badge-invoices-nf', 'nav-badge-invoices-nf-count', 0);
      setNavAlertBadge('nav-badge-billing', 'nav-badge-billing-count', 0);

      // Popular badges de Admin (somente onde precisa de aprovação: Pedidos da Loja e Gestão de Remessas)
      setNavAlertBadge('nav-badge-admin-store-orders', 'nav-badge-admin-store-orders-count', adm.open_store_orders);
      setNavAlertBadge('nav-badge-shipments', 'nav-badge-shipments-count', adm.open_shipments);

      if (adm.open_store_orders > 0) {
        notifications.push({
          count: adm.open_store_orders,
          title: `${adm.open_store_orders} ${adm.open_store_orders === 1 ? 'pedido da Loja' : 'pedidos da Loja'} aguardando aprovação`,
          sub: 'Status "Em aberto" — clique para conferir e aprovar para produção.',
          targetTab: 'tab-admin-store-orders'
        });
      }
      if (adm.open_shipments > 0) {
        notifications.push({
          count: adm.open_shipments,
          title: `${adm.open_shipments} ${adm.open_shipments === 1 ? 'remessa Flow' : 'remessas Flow'} aguardando aprovação`,
          sub: 'Status "Em aberto" — clique para conferir e liberar separação.',
          targetTab: 'tab-shipments'
        });
      }
    } else {
      // Limpar badges exclusivos de admin
      setNavAlertBadge('nav-badge-admin-store-orders', 'nav-badge-admin-store-orders-count', 0);
      setNavAlertBadge('nav-badge-shipments', 'nav-badge-shipments-count', 0);

      const motherPending = !isChildBranch ? (Number(cli.mother_pending_approvals) || 0) : 0;

      latestClientBillingDocKeys = Array.isArray(cli.billing_doc_keys) ? cli.billing_doc_keys : [];
      latestClientNfDocKeys = Array.isArray(cli.nf_doc_keys) ? cli.nf_doc_keys : [];

      // Se o cliente já está com a página Carteira ou Notas Fiscais aberta, já dá baixa imediata no sino
      const activePage = document.querySelector('.tab-page:not(.hidden)');
      if (activePage && activePage.id === 'tab-billing') {
        markClientDocsAsSeen('billing', latestClientBillingDocKeys);
      }
      if (activePage && activePage.id === 'tab-invoices-nf') {
        markClientDocsAsSeen('nf', latestClientNfDocKeys);
      }

      const canFinance = canCurrentUserSeeFinance();
      const seenBilling = getSeenDocSet('billing');
      const seenNf = getSeenDocSet('nf');

      const unseenBillingCount = canFinance ? latestClientBillingDocKeys.filter(k => !seenBilling.has(k)).length : 0;
      const unseenNfCount = canFinance ? latestClientNfDocKeys.filter(k => !seenNf.has(k)).length : 0;

      // Meus Pedidos e Aprovação de Compras (Conta Mãe)
      setNavAlertBadge('nav-badge-client-store-orders', 'nav-badge-client-store-orders-count', motherPending);
      setNavAlertBadge('badge-mother-approvals', 'badge-mother-approvals-count', motherPending);

      // Carteira e Notas Fiscais (Cliente): só aponta quando Admin lança novo Boleto/NF e dá baixa ao abrir a página
      setNavAlertBadge('nav-badge-billing', 'nav-badge-billing-count', unseenBillingCount);
      setNavAlertBadge('nav-badge-invoices-nf', 'nav-badge-invoices-nf-count', unseenNfCount);

      if (motherPending > 0) {
        notifications.push({
          count: motherPending,
          title: `${motherPending} ${motherPending === 1 ? 'pedido de sede' : 'pedidos de sedes'} para aprovar`,
          sub: 'Compra realizada na Loja Virtual aguardando aprovação da Matriz.',
          targetTab: 'tab-mother-approvals'
        });
      }
      if (unseenBillingCount > 0) {
        notifications.push({
          count: unseenBillingCount,
          title: `${unseenBillingCount} ${unseenBillingCount === 1 ? 'novo boleto / cobrança' : 'novos boletos / cobranças'} na Carteira`,
          sub: 'O Admin lançou Boleto e/ou NF — abra a Carteira para visualizar.',
          targetTab: 'tab-billing'
        });
      }
      if (unseenNfCount > 0) {
        notifications.push({
          count: unseenNfCount,
          title: `${unseenNfCount} ${unseenNfCount === 1 ? 'nova Nota Fiscal lançada' : 'novas Notas Fiscais lançadas'}`,
          sub: 'Clique para abrir Notas Fiscais e fazer o download.',
          targetTab: 'tab-invoices-nf'
        });
      }
    }

    const totalAlerts = notifications.reduce((acc, item) => acc + (Number(item.count) || 0), 0);

    // Atualizar badge do Sino no canto superior direito e na barra lateral esquerda
    const topBadge = document.getElementById('top-notification-bell-badge');
    const stripBadge = document.getElementById('strip-notification-bell-badge');
    const headerCountText = document.getElementById('top-bell-dropdown-badge-text');
    const dropdownList = document.getElementById('top-notification-dropdown-list');

    if (topBadge) {
      if (totalAlerts > 0) {
        topBadge.textContent = String(totalAlerts);
        topBadge.classList.remove('hidden');
      } else {
        topBadge.classList.add('hidden');
      }
    }
    if (stripBadge) {
      if (totalAlerts > 0) {
        stripBadge.textContent = String(totalAlerts);
        stripBadge.classList.remove('hidden');
      } else {
        stripBadge.classList.add('hidden');
      }
    }
    if (headerCountText) {
      headerCountText.textContent = totalAlerts > 0 ? `${totalAlerts} pendente(s)` : 'Em dia';
      headerCountText.style.color = totalAlerts > 0 ? '#dc2626' : '#16a34a';
    }

    if (dropdownList) {
      if (notifications.length === 0) {
        dropdownList.innerHTML = `
          <div style="padding: 1.5rem 1rem; text-align: center; color: #64748b; font-size: 0.8rem;">
            Nenhuma pendência ou notificação no momento.
          </div>
        `;
      } else {
        dropdownList.innerHTML = notifications.map(n => `
          <div class="top-bell-item" onclick="handleTopNotificationClick('${n.targetTab}')">
            <div class="top-bell-item-icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
            </div>
            <div class="top-bell-item-body">
              <div class="top-bell-item-title">${escapeHtml(n.title)}</div>
              <div class="top-bell-item-sub">${escapeHtml(n.sub)}</div>
            </div>
            <span class="nav-alert-badge" style="align-self: center;">${n.count}</span>
          </div>
        `).join('');
      }
    }
  } catch (err) {
    console.warn('Falha ao atualizar notificações:', err);
  }
}
window.refreshSystemNotifications = refreshSystemNotifications;

function toggleTopBellDropdown(event) {
  if (event) event.stopPropagation();
  const dropdown = document.getElementById('top-notification-dropdown');
  if (!dropdown) return;
  const isHidden = dropdown.classList.contains('hidden');
  if (isHidden) {
    refreshSystemNotifications();
    dropdown.classList.remove('hidden');
  } else {
    dropdown.classList.add('hidden');
  }
}
window.toggleTopBellDropdown = toggleTopBellDropdown;

function handleTopNotificationClick(targetTab) {
  const dropdown = document.getElementById('top-notification-dropdown');
  if (dropdown) dropdown.classList.add('hidden');
  if (targetTab) switchTab(targetTab);
}
window.handleTopNotificationClick = handleTopNotificationClick;

document.addEventListener('click', (e) => {
  const dropdown = document.getElementById('top-notification-dropdown');
  const wrapper = document.getElementById('top-bell-wrapper');
  if (dropdown && !dropdown.classList.contains('hidden')) {
    if (wrapper && !wrapper.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  }
});

function renderMotherApprovalsList() {
  const container = document.getElementById('mother-approvals-list');
  if (!container) return;

  const statusFilter = document.getElementById('filter-mother-approvals-status')?.value || 'pending';
  let list = [...(allMotherApprovalOrders || [])];

  if (statusFilter === 'pending' || statusFilter === 'aguardando_aprovacao_mae') {
    list = list.filter(o => o.status === 'aguardando_aprovacao_mae');
  } else if (statusFilter === 'approved') {
    list = list.filter(o => o.mother_approval_status === 'approved' && o.status !== 'aguardando_aprovacao_mae');
  } else if (statusFilter === 'rejected' || statusFilter === 'recusado_matriz') {
    list = list.filter(o => o.status === 'recusado_matriz' || o.mother_approval_status === 'rejected');
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 2.5rem; color: var(--text-muted);">
        Nenhum pedido encontrado com o filtro selecionado.
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(o => {
    const dateStr = formatServerDateTime(o.created_at);
    const isFlow = o.delivery_type === 'flow';
    const isPending = o.status === 'aguardando_aprovacao_mae';

    return `
      <div class="card" style="padding: 1.25rem 1.5rem; background: #ffffff; border: 1px solid #e2e8f0; border-left: 5px solid ${isPending ? '#7c3aed' : '#16a34a'}; border-radius: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.85rem; margin-bottom: 1rem; flex-wrap: wrap; gap: 0.85rem;">
          <div style="display: flex; flex-direction: column; gap: 0.3rem;">
            ${getStoreDeliveryTypeBadge(isFlow)}
            <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
              <span style="font-family: monospace; font-weight: 800; font-size: 1.05rem; color: var(--primary);">${escapeHtml(o.code)}</span>
              <span style="font-weight: 800; color: #0f172a;">${o.branch_number ? `Sede Nº ${escapeHtml(o.branch_number)} — ` : ''}${escapeHtml(o.client_name || '')}</span>
              <span style="font-size: 0.8rem; color: #64748b;">Solicitado em ${dateStr}</span>
            </div>
            <div style="font-size: 0.84rem; color: #334155;">
              <strong>Faturar para (CNPJ Pagador):</strong> <span style="color: var(--primary); font-weight: 800;">${escapeHtml(o.billing_name || o.client_name || '-')} ${o.billing_cnpj ? '(' + escapeHtml(o.billing_cnpj) + ')' : ''}</span>
              • <strong>Condição:</strong> ${escapeHtml(o.payment_method || '30 DIAS BOLETO')}
            </div>
            ${Number(o.budget_exceeded) === 1 ? `
              <div style="margin-top: 0.25rem; display: inline-flex; align-items: center; gap: 0.45rem; background: #fffbeb; border: 1px solid #fde68a; color: #92400e; padding: 0.28rem 0.65rem; border-radius: 6px; font-size: 0.76rem; font-weight: 700; width: fit-content;">
                <span>Limite de verba da sede ultrapassado</span>
                ${o.budget_limit_snapshot !== null && o.budget_limit_snapshot !== undefined ? `<span style="font-weight: 600;">(Verba: ${formatCurrencyBR(o.budget_limit_snapshot)} • Saldo na hora do pedido: ${formatCurrencyBR(o.budget_remaining_snapshot || 0)})</span>` : ''}
              </div>
            ` : ''}
            ${Number(o.auto_approved_by_budget) === 1 ? `
              <div style="margin-top: 0.25rem; display: inline-flex; align-items: center; background: #f0fdf4; border: 1px solid #bbf7d0; color: #15803d; padding: 0.24rem 0.6rem; border-radius: 6px; font-size: 0.74rem; font-weight: 700; width: fit-content;">
                Aprovado automaticamente dentro da verba da sede
              </div>
            ` : ''}
          </div>

          <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
            ${getStoreOrderStatusBadge(o.status)}
            <strong style="font-size: 1.08rem; color: var(--primary); margin-left: 0.25rem;">${formatCurrencyBR(o.total_amount)}</strong>
            ${isPending ? `
              <button type="button" class="btn btn-primary btn-sm" onclick="handleMotherOrderApproval(${o.id}, 'approve')" style="background: #16a34a; border-color: #16a34a; font-weight: 700; padding: 0.45rem 0.9rem;">
                Aprovar Compra
              </button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="handleMotherOrderApproval(${o.id}, 'reject')" style="color: #dc2626; border-color: #fecaca; font-weight: 700; padding: 0.45rem 0.85rem;">
                Recusar
              </button>
            ` : ''}
            <button type="button" class="btn btn-secondary btn-sm" onclick="openStoreOrderDetailPage(${o.id}, 'tab-mother-approvals')">
              Ver Detalhes
            </button>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 0.45rem;">
          ${(o.items || []).map(it => `
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; color: #334155;">
              <div><strong>${escapeHtml(it.product_name)}</strong> <span style="color: #64748b;">(${it.tier_qty} pçs × ${formatCurrencyBR(it.unit_price)})</span></div>
              <div style="font-weight: 700; color: #0f172a;">${formatCurrencyBR(it.total_price)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}
window.renderMotherApprovalsList = renderMotherApprovalsList;

async function handleMotherOrderApproval(orderId, action) {
  let rejectionReason = '';
  if (action === 'reject') {
    const reason = prompt('Informe o motivo da recusa deste pedido (opcional):', '');
    if (reason === null) return;
    rejectionReason = reason;
  } else {
    if (!confirm('Confirma a aprovação desta compra? O pedido será liberado para conferência e produção da gráfica.')) return;
  }

  try {
    const res = await fetch(`/api/store/orders/${orderId}/mother-approval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, rejection_reason: rejectionReason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao processar aprovação.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    await loadMotherApprovals();
    if (typeof loadClientStoreOrders === 'function') loadClientStoreOrders();
  } catch (err) {
    alert(err.message);
  }
}
window.handleMotherOrderApproval = handleMotherOrderApproval;

// --------------------------------------------------------------------------
// 8. MÓDULO DE INTEGRAÇÃO AUTOMATIZADA FLOW (API & WEBHOOK POR SKU)
// --------------------------------------------------------------------------

let activeIntegrationClientId = null;
let currentIntegrationProducts = [];

async function loadIntegrationsPanel(selectedClientId = null) {
  if (currentRole !== 'admin') return;
  const selectorBox = document.getElementById('integration-admin-client-selector-box');
  const clientSelect = document.getElementById('integration-client-select');
  const isAdmin = currentRole === 'admin';

  if (selectorBox) {
    if (isAdmin) selectorBox.classList.remove('hidden');
    else selectorBox.classList.add('hidden');
  }

  if (selectedClientId) {
    activeIntegrationClientId = Number(selectedClientId);
  } else if (!isAdmin && currentAuthUser) {
    activeIntegrationClientId = Number(currentAuthUser.parent_client_id || currentAuthUser.id);
  }

  try {
    let url = '/api/integrations/config';
    if (isAdmin && activeIntegrationClientId) {
      url += `?client_id=${activeIntegrationClientId}`;
    }

    const res = await fetch(url);
    if (!res.ok) throw new Error('Falha ao carregar configurações de integração.');
    const data = await res.json();

    // Popular seletor de clientes para o Admin
    if (isAdmin && clientSelect && Array.isArray(data.clients_list)) {
      const targetId = (data.client && data.client.id) || activeIntegrationClientId || (data.clients_list[0] && data.clients_list[0].id);
      activeIntegrationClientId = targetId ? Number(targetId) : null;

      clientSelect.innerHTML = data.clients_list.map(c => `
        <option value="${c.id}" ${Number(c.id) === Number(activeIntegrationClientId) ? 'selected' : ''}>
          ${escapeHtml(c.name)} ${c.cnpj_cpf ? '(' + escapeHtml(c.cnpj_cpf) + ')' : ''}
        </option>
      `).join('');
    }

    const clientNameLabel = document.getElementById('integration-current-client-label');
    if (clientNameLabel) {
      clientNameLabel.textContent = data.client ? data.client.name : (currentAuthUser?.name || '-');
    }

    const cfg = data.integration || {};
    const apiKeyEl = document.getElementById('integration-api-key');
    const isActiveEl = document.getElementById('integration-is-active');
    const webhookUrlEl = document.getElementById('integration-webhook-url');
    const webhookSecretEl = document.getElementById('integration-webhook-secret');
    const freightRuleEl = document.getElementById('integration-freight-rule');
    const docApiKeyEl = document.getElementById('doc-sample-api-key');

    if (apiKeyEl) apiKeyEl.value = cfg.api_key || '';
    if (docApiKeyEl) docApiKeyEl.textContent = cfg.api_key || 'pflow_live_...';
    if (isActiveEl) isActiveEl.value = String(cfg.is_active !== undefined ? cfg.is_active : 1);
    if (webhookUrlEl) webhookUrlEl.value = cfg.webhook_url || '';
    if (webhookSecretEl) webhookSecretEl.value = cfg.webhook_secret || '';
    if (freightRuleEl) freightRuleEl.value = cfg.default_freight_rule || 'cheapest';

    currentIntegrationProducts = Array.isArray(data.products) ? data.products : [];
    renderIntegrationSkusTable(currentIntegrationProducts);
    renderIntegrationLogsTable(Array.isArray(data.logs) ? data.logs : []);

    // Sugerir um número de pedido externo no simulador se estiver vazio
    const simExtOrderInput = document.getElementById('sim-external-order-id');
    if (simExtOrderInput && !simExtOrderInput.value) {
      const prefix = (data.client && data.client.name)
        ? data.client.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'PED'
        : 'BNK';
      simExtOrderInput.value = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
  } catch (err) {
    console.error('Erro em loadIntegrationsPanel:', err);
  }
}
window.loadIntegrationsPanel = loadIntegrationsPanel;

function renderIntegrationSkusTable(products) {
  const tbody = document.getElementById('integration-skus-tbody');
  const simSelect = document.getElementById('sim-product-sku');
  const docSkuEl = document.getElementById('doc-sample-sku');

  if (simSelect) {
    if (!products || products.length === 0) {
      simSelect.innerHTML = '<option value="">Nenhum produto Flow cadastrado para este cliente</option>';
    } else {
      simSelect.innerHTML = products.map(p => `
        <option value="${escapeHtml(p.code)}">${escapeHtml(p.code)} — ${escapeHtml(p.name)} (Saldo: ${p.stock_quantity || 0} un)</option>
      `).join('');
    }
  }

  if (docSkuEl && products && products.length > 0) {
    docSkuEl.textContent = products[0].code;
  }

  if (!tbody) return;

  if (!products || products.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; padding: 2rem; color: var(--text-muted);">
          Nenhum produto cadastrado no estoque Flow para este cliente. Cadastre produtos na aba "Meus Produtos" para gerar os SKUs de integração.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = products.map(p => {
    const img = p.image_url || '/images/logow2.png';
    const stock = Number(p.stock_quantity) || 0;
    const hasDimensions = Number(p.unit_weight) > 0 && Number(p.max_qty_per_box) > 0;

    return `
      <tr>
        <td>
          <img src="${escapeHtml(img)}" alt="${escapeHtml(p.name)}" style="width: 38px; height: 38px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color);">
        </td>
        <td>
          <span style="font-family: monospace; font-weight: 800; font-size: 0.9rem; color: var(--primary);">${escapeHtml(p.code)}</span>
        </td>
        <td style="font-weight: 700; color: var(--text-primary);">${escapeHtml(p.name)}</td>
        <td>
          <span style="font-weight: 800; color: ${stock > 0 ? '#16a34a' : '#dc2626'};">
            ${stock} un.
          </span>
        </td>
        <td style="font-size: 0.78rem; color: #475569;">
          ${(p.unit_weight || 0)} kg • ${p.unit_length || 0}x${p.unit_width || 0}x${p.unit_height || 0} cm
        </td>
        <td style="font-size: 0.78rem; color: #475569;">
          Máx ${p.max_qty_per_box || 1} un/cx (${p.box_length || 0}x${p.box_width || 0}x${p.box_height || 0} cm)
        </td>
        <td>
          ${hasDimensions && stock > 0
            ? '<span style="color: #16a34a; font-weight: 700; font-size: 0.78rem;">Pronto p/ Envio</span>'
            : (stock <= 0
                ? '<span style="color: #dc2626; font-weight: 700; font-size: 0.78rem;">Sem Estoque</span>'
                : '<span style="color: #d97706; font-weight: 700; font-size: 0.78rem;">Verificar Cubagem</span>')}
        </td>
        <td style="text-align: right;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="copySingleSku('${escapeHtml(p.code)}')" style="font-size: 0.75rem; font-weight: 700; padding: 0.28rem 0.65rem;">
            Copiar SKU
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderIntegrationLogsTable(logs) {
  const tbody = document.getElementById('integration-logs-tbody');
  if (!tbody) return;

  if (!logs || logs.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 2rem; color: var(--text-muted);">
          Nenhum evento de integração registrado ainda. Use o Simulador acima ou envie um pedido via API para testar.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = logs.map(l => {
    const dateStr = formatServerDateTime(l.created_at);
    const isInbound = l.direction === 'inbound';
    const isOk = l.status === 'success';

    const dirLabel = isInbound
      ? '<span style="color: #2563eb; font-weight: 800;">Entrada (Pedido API)</span>'
      : '<span style="color: #59338f; font-weight: 800;">Saída (Webhook Status/Rastreio)</span>';

    let eventDesc = l.event_type;
    if (l.event_type === 'order.created') eventDesc = 'Recebimento de Pedido por SKU';
    else if (l.event_type === 'shipment.created') eventDesc = 'Confirmação de Remessa Criada';
    else if (l.event_type === 'shipment.status_updated') {
      try {
        const parsed = JSON.parse(l.payload_json || '{}');
        eventDesc = `Status: ${parsed.status_label || parsed.status || '-'}${parsed.tracking_code ? ' • Rastreio: ' + parsed.tracking_code : ''}`;
      } catch (_) {
        eventDesc = 'Atualização de Status / Rastreio';
      }
    } else if (l.event_type === 'webhook.test') {
      eventDesc = 'Disparo de Teste de Webhook';
    }

    const statusText = isOk
      ? `<span style="color: #16a34a; font-weight: 700;">Sucesso ${l.response_status ? '(HTTP ' + l.response_status + ')' : ''}</span>`
      : `<span style="color: #dc2626; font-weight: 700;" title="${escapeHtml(l.response_body || '')}">Falha ${l.response_status ? '(HTTP ' + l.response_status + ')' : ''}</span>`;

    return `
      <tr>
        <td style="white-space: nowrap; color: #475569;">${dateStr}</td>
        <td>${dirLabel}</td>
        <td style="font-weight: 600; color: #0f172a;">${escapeHtml(eventDesc)}</td>
        <td style="font-family: monospace; font-weight: 700;">${escapeHtml(l.external_order_id || '-')}</td>
        <td style="font-family: monospace; font-weight: 800; color: var(--primary);">${escapeHtml(l.shipment_code || '-')}</td>
        <td>${statusText}</td>
        <td style="text-align: right;">
          ${(!isInbound && l.shipment_id)
            ? `<button type="button" class="btn btn-secondary btn-sm" onclick="resendIntegrationWebhook(${l.id})" style="font-size: 0.73rem; font-weight: 700; padding: 0.25rem 0.6rem;">Reenviar Webhook</button>`
            : '<span style="color: #94a3b8; font-size: 0.75rem;">-</span>'}
        </td>
      </tr>
    `;
  }).join('');
}

async function saveIntegrationConfig(event) {
  if (event) event.preventDefault();

  const payload = {
    client_id: activeIntegrationClientId,
    is_active: Number(document.getElementById('integration-is-active')?.value ?? 1),
    webhook_url: (document.getElementById('integration-webhook-url')?.value || '').trim(),
    webhook_secret: (document.getElementById('integration-webhook-secret')?.value || '').trim(),
    default_freight_rule: document.getElementById('integration-freight-rule')?.value || 'cheapest'
  };

  try {
    const res = await fetch('/api/integrations/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar configuração de integração.');

    if (typeof showToast === 'function') showToast(data.message, 'success');
    await loadIntegrationsPanel(activeIntegrationClientId);
  } catch (err) {
    alert(err.message);
  }
}
window.saveIntegrationConfig = saveIntegrationConfig;

async function regenerateIntegrationApiKey() {
  if (!confirm('Deseja gerar uma nova Chave de API (API Key)? A chave anterior deixará de funcionar imediatamente no site do cliente.')) return;

  try {
    const res = await fetch('/api/integrations/regenerate-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: activeIntegrationClientId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao gerar nova chave.');

    document.getElementById('integration-api-key').value = data.api_key || '';
    const docKey = document.getElementById('doc-sample-api-key');
    if (docKey) docKey.textContent = data.api_key || '';

    if (typeof showToast === 'function') showToast(data.message, 'success');
  } catch (err) {
    alert(err.message);
  }
}
window.regenerateIntegrationApiKey = regenerateIntegrationApiKey;

async function testClientIntegrationWebhook() {
  const webhookUrl = (document.getElementById('integration-webhook-url')?.value || '').trim();
  if (!webhookUrl) {
    alert('Preencha o campo "URL de Webhook do Site do Cliente" antes de disparar o teste.');
    return;
  }

  try {
    const res = await fetch('/api/integrations/test-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: activeIntegrationClientId,
        webhook_url: webhookUrl
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao testar webhook.');

    if (typeof showToast === 'function') {
      showToast(data.message, data.success ? 'success' : 'warning');
    } else {
      alert(data.message);
    }
    await loadIntegrationsPanel(activeIntegrationClientId);
  } catch (err) {
    alert(err.message);
  }
}
window.testClientIntegrationWebhook = testClientIntegrationWebhook;

async function resendIntegrationWebhook(logId) {
  try {
    const res = await fetch(`/api/integrations/resend-webhook/${logId}`, {
      method: 'POST'
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao reenviar webhook.');

    if (typeof showToast === 'function') {
      showToast(data.message, data.success ? 'success' : 'warning');
    }
    await loadIntegrationsPanel(activeIntegrationClientId);
  } catch (err) {
    alert(err.message);
  }
}
window.resendIntegrationWebhook = resendIntegrationWebhook;

function copyIntegrationText(inputId, toastMessage) {
  const el = document.getElementById(inputId);
  if (!el || !el.value) return;
  navigator.clipboard.writeText(el.value).then(() => {
    if (typeof showToast === 'function') showToast(toastMessage || 'Copiado!', 'success');
  });
}
window.copyIntegrationText = copyIntegrationText;

function copySingleSku(skuCode) {
  navigator.clipboard.writeText(skuCode).then(() => {
    if (typeof showToast === 'function') showToast(`SKU "${skuCode}" copiado para a área de transferência!`, 'success');
  });
}
window.copySingleSku = copySingleSku;

function copyAllIntegrationSkus() {
  if (!currentIntegrationProducts || currentIntegrationProducts.length === 0) {
    alert('Não há produtos/SKUs cadastrados para este cliente.');
    return;
  }
  const text = currentIntegrationProducts
    .map(p => `SKU: ${p.code} | Produto: ${p.name} | Estoque Flow: ${p.stock_quantity || 0} un`)
    .join('\n');

  navigator.clipboard.writeText(text).then(() => {
    if (typeof showToast === 'function') showToast('Lista completa de SKUs copiada!', 'success');
  });
}
window.copyAllIntegrationSkus = copyAllIntegrationSkus;

function copyIntegrationDocSpec() {
  const apiKey = document.getElementById('integration-api-key')?.value || 'pflow_live_...';
  const sampleSku = (currentIntegrationProducts[0] && currentIntegrationProducts[0].code) || 'SKU-001';
  const baseUrl = window.location.origin;

  const specText = `=== DOCUMENTAÇÃO DE INTEGRAÇÃO PERSONALIZA FLOW ===
Endpoint Criar Pedido (POST): ${baseUrl}/api/integrations/v1/orders
Endpoint Consultar Estoque SKUs (GET): ${baseUrl}/api/integrations/v1/products
Endpoint Consultar Status/Rastreio (GET): ${baseUrl}/api/integrations/v1/orders/:external_order_id

Header de Autenticação:
X-API-Key: ${apiKey}

Exemplo JSON (POST ${baseUrl}/api/integrations/v1/orders):
{
  "external_order_id": "BNK-1042",
  "recipient": {
    "name": "Nome do Comprador",
    "document": "000.000.000-00",
    "phone": "(48) 99999-0000",
    "email": "cliente@email.com"
  },
  "address": {
    "cep": "88015200",
    "street": "Rua Felipe Schmidt",
    "number": "120",
    "complement": "Sala 02",
    "neighborhood": "Centro",
    "city": "Florianópolis",
    "state": "SC"
  },
  "items": [
    { "sku": "${sampleSku}", "quantity": 1 }
  ]
}`;

  navigator.clipboard.writeText(specText).then(() => {
    if (typeof showToast === 'function') showToast('Documentação técnica copiada para enviar ao desenvolvedor do cliente!', 'success');
  });
}
window.copyIntegrationDocSpec = copyIntegrationDocSpec;

async function lookupSimulatorCep(rawCep) {
  const clean = String(rawCep || '').replace(/\D/g, '');
  if (clean.length !== 8) return;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
    const data = await res.json();
    if (data && !data.erro) {
      if (data.logradouro) document.getElementById('sim-dest-address').value = data.logradouro;
      if (data.bairro) document.getElementById('sim-dest-neighborhood').value = data.bairro;
      if (data.localidade) document.getElementById('sim-dest-city').value = data.localidade;
      if (data.uf) document.getElementById('sim-dest-state').value = data.uf;
    }
  } catch (_) {}
}
window.lookupSimulatorCep = lookupSimulatorCep;

async function submitIntegrationSimulatedOrder(event) {
  event.preventDefault();

  const sku = document.getElementById('sim-product-sku')?.value;
  if (!sku) {
    alert('Selecione um produto (SKU do Flow) para simular o pedido.');
    return;
  }

  const apiKey = document.getElementById('integration-api-key')?.value || '';
  const payload = {
    client_id: activeIntegrationClientId,
    api_key: apiKey,
    external_order_id: document.getElementById('sim-external-order-id').value.trim(),
    recipient: {
      name: document.getElementById('sim-recipient-name').value.trim()
    },
    address: {
      cep: document.getElementById('sim-dest-cep').value.trim(),
      street: document.getElementById('sim-dest-address').value.trim(),
      number: document.getElementById('sim-dest-number').value.trim(),
      neighborhood: document.getElementById('sim-dest-neighborhood').value.trim(),
      city: document.getElementById('sim-dest-city').value.trim(),
      state: document.getElementById('sim-dest-state').value.trim().toUpperCase()
    },
    items: [
      {
        sku,
        quantity: parseInt(document.getElementById('sim-product-qty').value, 10) || 1
      }
    ]
  };

  const btn = document.getElementById('btn-run-integration-sim');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/integrations/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao simular pedido integrado.');

    if (typeof showToast === 'function') {
      showToast(`Remessa ${data.shipment.shipment_code} (Pedido #${payload.external_order_id}) recebida automaticamente em Gestão de Remessas!`, 'success');
    }

    // Gerar próximo número de pedido de exemplo
    const nextNum = Math.floor(1000 + Math.random() * 9000);
    const prefix = payload.external_order_id.split('-')[0] || 'BNK';
    document.getElementById('sim-external-order-id').value = `${prefix}-${nextNum}`;

    await loadIntegrationsPanel(activeIntegrationClientId);
    if (typeof loadShipments === 'function') loadShipments();
    if (typeof loadProducts === 'function') loadProducts();
    if (typeof refreshSystemNotifications === 'function') refreshSystemNotifications();
  } catch (err) {
    alert(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.submitIntegrationSimulatedOrder = submitIntegrationSimulatedOrder;






// ==========================================================================
// 9. MÓDULO DE EMISSÃO DE NF-E (REMESSA DE BRINDE) — INTEGRAÇÃO BLING API V3
// ==========================================================================

let cachedBlingConfig = null;
let cachedBlingNaturezas = [];
let currentBlingModalPreview = null;

async function loadBlingSettings() {
  if (currentRole !== 'admin') return;
  try {
    const res = await fetch('/api/bling/config');
    if (!res.ok) return;
    const cfg = await res.json();
    cachedBlingConfig = cfg;

    const badge = document.getElementById('badge-bling-status');
    const cbInput = document.getElementById('input-bling-callback-url');
    const cidInput = document.getElementById('input-bling-client-id');
    const secInput = document.getElementById('input-bling-client-secret');
    const ncmInput = document.getElementById('input-bling-default-ncm');
    const valInput = document.getElementById('input-bling-default-unit-value');
    const origSelect = document.getElementById('select-bling-default-origin');
    const freteSelect = document.getElementById('select-bling-default-frete');
    const obsInput = document.getElementById('input-bling-default-obs');
    const natSelect = document.getElementById('select-bling-natureza');
    const discBtn = document.getElementById('btn-bling-disconnect');

    if (cbInput) cbInput.value = cfg.callback_url || `${window.location.origin}/api/bling/callback`;
    if (cidInput) cidInput.value = cfg.client_id || '';
    if (secInput) {
      secInput.value = '';
      secInput.placeholder = cfg.has_client_secret
        ? `Secret salvo (${cfg.client_secret_masked}). Cole um novo apenas se desejar substituir.`
        : 'Cole o Client Secret do aplicativo Bling';
    }
    if (ncmInput) ncmInput.value = cfg.default_ncm || '3926.90.90';
    if (valInput) valInput.value = cfg.default_unit_value ?? 10;
    if (origSelect) origSelect.value = String(cfg.default_origin ?? 0);
    if (freteSelect) freteSelect.value = String(cfg.default_frete_por_conta ?? 0);
    if (obsInput) obsInput.value = cfg.default_obs || 'Remessa de brindes promocionais sem valor comercial.';
    const autoEmitChk = document.getElementById('input-bling-auto-emit-me-cart');
    if (autoEmitChk) autoEmitChk.checked = cfg.auto_emit_before_me_cart !== false;

    if (badge) {
      if (cfg.is_connected) {
        badge.textContent = '✓ Bling Conectado (OAuth Ativo)';
        badge.style.background = '#ecfdf5';
        badge.style.color = '#15803d';
      } else if (cfg.has_credentials) {
        badge.textContent = '⚠ Credenciais salvas — clique em Conectar';
        badge.style.background = '#fffbeb';
        badge.style.color = '#b45309';
      } else {
        badge.textContent = 'Não Conectado';
        badge.style.background = '#f1f5f9';
        badge.style.color = '#475569';
      }
    }

    if (discBtn) {
      discBtn.classList.toggle('hidden', !cfg.is_connected);
    }

    if (natSelect) {
      if (cachedBlingNaturezas.length > 0) {
        renderBlingNaturezaOptions(natSelect, cachedBlingNaturezas, cfg.natureza_operacao_id);
      } else if (cfg.natureza_operacao_id) {
        natSelect.innerHTML = `<option value="${escapeHtml(cfg.natureza_operacao_id)}" selected>${escapeHtml(cfg.natureza_operacao_label || 'Natureza #' + cfg.natureza_operacao_id)}</option>`;
      } else {
        natSelect.innerHTML = `<option value="">— ${cfg.is_connected ? 'Clique em "Carregar Naturezas de Operação"' : 'Conecte o Bling primeiro'} —</option>`;
      }
    }
  } catch (err) {
    console.error('Erro ao carregar configurações do Bling:', err);
  }
}
window.loadBlingSettings = loadBlingSettings;

function renderBlingNaturezaOptions(selectEl, list, selectedId) {
  if (!selectEl) return;
  const opts = ['<option value="">— Selecione a Natureza de Operação —</option>'];
  list.forEach(n => {
    const sel = String(n.id) === String(selectedId || '') ? 'selected' : '';
    opts.push(`<option value="${escapeHtml(n.id)}" ${sel}>${escapeHtml(n.descricao)} (ID ${escapeHtml(n.id)})</option>`);
  });
  selectEl.innerHTML = opts.join('');
}

async function saveBlingSettings(silent = false) {
  const natSelect = document.getElementById('select-bling-natureza');
  const selectedOpt = natSelect && natSelect.selectedIndex >= 0 ? natSelect.options[natSelect.selectedIndex] : null;
  const natId = natSelect ? natSelect.value : '';
  const natLabel = (natId && selectedOpt) ? selectedOpt.textContent.replace(/\s*\(ID\s*\d+\)\s*$/, '').trim() : '';

  const payload = {
    client_id: (document.getElementById('input-bling-client-id')?.value || '').trim(),
    client_secret: (document.getElementById('input-bling-client-secret')?.value || '').trim(),
    natureza_operacao_id: natId,
    natureza_operacao_label: natLabel,
    default_ncm: (document.getElementById('input-bling-default-ncm')?.value || '').trim(),
    default_unit_value: parseFloat(document.getElementById('input-bling-default-unit-value')?.value) || 10,
    default_origin: parseInt(document.getElementById('select-bling-default-origin')?.value, 10) || 0,
    default_frete_por_conta: parseInt(document.getElementById('select-bling-default-frete')?.value, 10) || 0,
    default_obs: (document.getElementById('input-bling-default-obs')?.value || '').trim(),
    auto_emit_before_me_cart: document.getElementById('input-bling-auto-emit-me-cart')?.checked !== false
  };

  try {
    const res = await fetch('/api/bling/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao salvar configurações do Bling.');

    if (!silent && typeof showToast === 'function') {
      showToast(data.message || 'Configurações do Bling salvas com sucesso!', 'success');
    }
    await loadBlingSettings();
    return true;
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
    return false;
  }
}
window.saveBlingSettings = saveBlingSettings;

function copyBlingCallbackUrl() {
  const input = document.getElementById('input-bling-callback-url');
  if (!input || !input.value) return;
  navigator.clipboard?.writeText(input.value).then(() => {
    if (typeof showToast === 'function') showToast('URL de Callback do Bling copiada!', 'success');
  }).catch(() => {
    input.select();
    document.execCommand('copy');
    if (typeof showToast === 'function') showToast('URL de Callback copiada!', 'success');
  });
}
window.copyBlingCallbackUrl = copyBlingCallbackUrl;

async function connectBlingOAuth() {
  // Salvar credenciais antes de abrir o popup OAuth
  const saved = await saveBlingSettings(true);
  if (!saved) return;

  try {
    const res = await fetch('/api/bling/authorize-url');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Não foi possível iniciar a conexão com o Bling.');

    const popup = window.open(data.authorize_url, 'bling_oauth_popup', 'width=680,height=760,scrollbars=yes');
    if (!popup) {
      // Fallback caso o navegador bloqueie popup
      window.location.href = data.authorize_url;
    } else if (typeof showToast === 'function') {
      showToast('Autorize o acesso na janela do Bling para concluir a conexão.', 'info');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  }
}
window.connectBlingOAuth = connectBlingOAuth;

async function disconnectBlingAccount() {
  if (!confirm('Desconectar a conta Bling atual? Você precisará autorizar novamente para emitir NF-e.')) return;
  try {
    const res = await fetch('/api/bling/disconnect', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao desconectar Bling.');
    cachedBlingNaturezas = [];
    if (typeof showToast === 'function') showToast(data.message || 'Bling desconectado.', 'success');
    await loadBlingSettings();
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
  }
}
window.disconnectBlingAccount = disconnectBlingAccount;

async function loadBlingNaturezasFromApi(notify = false) {
  try {
    const res = await fetch('/api/bling/naturezas');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao carregar Naturezas de Operação do Bling.');

    cachedBlingNaturezas = Array.isArray(data.naturezas) ? data.naturezas : [];
    const natSelect = document.getElementById('select-bling-natureza');
    const currentSelected = (natSelect && natSelect.value) || (cachedBlingConfig && cachedBlingConfig.natureza_operacao_id) || '';

    // Tentar pré-selecionar automaticamente uma natureza que contenha "brinde" ou "remessa" se ainda não houver seleção
    let autoSelectId = currentSelected;
    if (!autoSelectId && cachedBlingNaturezas.length > 0) {
      const match = cachedBlingNaturezas.find(n => /brinde|bonifica|remessa/i.test(n.descricao || ''));
      if (match) autoSelectId = match.id;
    }

    if (natSelect) {
      renderBlingNaturezaOptions(natSelect, cachedBlingNaturezas, autoSelectId);
    }

    if (notify && typeof showToast === 'function') {
      showToast(`${cachedBlingNaturezas.length} Natureza(s) de Operação carregada(s) do Bling! Selecione a de Remessa de Brinde e salve.`, 'success');
    }
    return cachedBlingNaturezas;
  } catch (err) {
    if (notify) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
      else alert(err.message);
    }
    return [];
  }
}
window.loadBlingNaturezasFromApi = loadBlingNaturezasFromApi;

// Ouvir retorno automático do popup OAuth do Bling
window.addEventListener('message', (event) => {
  if (!event || !event.data || event.data.type !== 'bling-oauth-result') return;
  if (event.data.success) {
    if (typeof showToast === 'function') {
      showToast('Bling conectado com sucesso! Carregando Naturezas de Operação...', 'success');
    }
    loadBlingSettings().then(() => loadBlingNaturezasFromApi(false));
  } else {
    if (typeof showToast === 'function') {
      showToast(event.data.message || 'Falha ao conectar Bling.', 'error');
    }
  }
});

function toggleBlingIeField() {
  const indEl = document.getElementById('bling-nfe-rec-ind-ie');
  const wrap = document.getElementById('bling-nfe-rec-ie-wrap');
  if (!indEl || !wrap) return;
  wrap.classList.toggle('hidden', String(indEl.value) !== '1');
}
window.toggleBlingIeField = toggleBlingIeField;

async function populateBlingModalNaturezas(forceFetch = false, selectedId = '') {
  const sel = document.getElementById('bling-nfe-natureza');
  if (!sel) return;

  const fallbackId = selectedId || sel.value || (currentBlingModalPreview && currentBlingModalPreview.natureza_operacao_id) || '';
  const fallbackLabel = (currentBlingModalPreview && currentBlingModalPreview.natureza_operacao_label) || '';

  if (forceFetch || cachedBlingNaturezas.length === 0) {
    if (currentBlingModalPreview && currentBlingModalPreview.bling_connected) {
      sel.innerHTML = '<option value="">Buscando naturezas no Bling...</option>';
      await loadBlingNaturezasFromApi(false);
    }
  }

  if (cachedBlingNaturezas.length > 0) {
    let effId = fallbackId;
    if (!effId) {
      const match = cachedBlingNaturezas.find(n => /brinde|bonifica|remessa/i.test(n.descricao || ''));
      if (match) effId = match.id;
    }
    renderBlingNaturezaOptions(sel, cachedBlingNaturezas, effId);
  } else if (fallbackId) {
    sel.innerHTML = `<option value="${escapeHtml(fallbackId)}" selected>${escapeHtml(fallbackLabel || 'Natureza #' + fallbackId)}</option>`;
  } else {
    sel.innerHTML = '<option value="">— Conecte o Bling em Configurações para listar —</option>';
  }
}
window.populateBlingModalNaturezas = populateBlingModalNaturezas;

function recalcBlingNfeTotal() {
  const tbody = document.getElementById('bling-nfe-items-tbody');
  const totalEl = document.getElementById('bling-nfe-items-total');
  if (!tbody || !totalEl) return;

  let grandTotal = 0;
  tbody.querySelectorAll('tr[data-item-idx]').forEach(tr => {
    const qty = parseFloat(tr.querySelector('.bling-item-qty')?.value) || 0;
    const val = parseFloat(tr.querySelector('.bling-item-val')?.value) || 0;
    const sub = qty * val;
    grandTotal += sub;
    const subCell = tr.querySelector('.bling-item-sub');
    if (subCell) {
      subCell.textContent = sub.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }
  });

  totalEl.textContent = `Total dos Produtos: ${grandTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
}
window.recalcBlingNfeTotal = recalcBlingNfeTotal;

function renderBlingExistingNfBox(nf, shipmentId) {
  const box = document.getElementById('bling-nfe-existing-box');
  if (!box) return;
  if (!nf || !nf.bling_nfe_id) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  const st = String(nf.nf_status || 'pendente').toLowerCase();
  const isAuth = st === 'autorizada';
  const isRej = st === 'rejeitada';
  box.style.background = isAuth ? '#f0fdf4' : (isRej ? '#fef2f2' : '#fffbeb');
  box.style.borderColor = isAuth ? '#86efac' : (isRej ? '#fca5a5' : '#fde68a');

  const statusText = isAuth
    ? 'Autorizada pela SEFAZ'
    : (isRej ? 'Rejeitada pela SEFAZ' : (st === 'cancelada' ? 'Cancelada' : 'Pendente / Aguardando SEFAZ'));
  const statusColor = isAuth ? '#15803d' : (isRej ? '#b91c1c' : '#b45309');

  box.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.65rem;">
      <div>
        <div style="font-size: 0.86rem; font-weight: 800; color: ${statusColor};">
          NF-e Bling ${nf.nf_number ? '#' + escapeHtml(nf.nf_number) : '(ID ' + escapeHtml(nf.bling_nfe_id) + ')'}${nf.nf_serie ? ' • Série ' + escapeHtml(nf.nf_serie) : ''} — ${statusText}
        </div>
        ${nf.nf_key ? `
          <div style="margin-top: 0.35rem; font-size: 0.76rem; color: #334155;">
            <strong>Chave de Acesso (44 dígitos):</strong>
            <code style="background: #ffffff; border: 1px solid #cbd5e1; padding: 0.15rem 0.4rem; border-radius: 4px; font-size: 0.73rem; user-select: all;">${escapeHtml(nf.nf_key)}</code>
            <button type="button" class="btn btn-secondary btn-sm" onclick="copyBlingNfKey('${escapeHtml(nf.nf_key)}')" style="padding: 0.12rem 0.5rem; font-size: 0.7rem; margin-left: 0.3rem; background: #fff; border: 1px solid #cbd5e1; color: #334155;">Copiar Chave</button>
          </div>
          <div style="margin-top: 0.2rem; font-size: 0.73rem; color: #15803d; font-weight: 600;">
            ✓ Esta chave será enviada automaticamente junto com a etiqueta do Melhor Envio.
          </div>
        ` : ''}
        ${nf.nf_error ? `<div style="margin-top: 0.35rem; font-size: 0.76rem; color: #b91c1c; font-weight: 600;">Aviso/Erro: ${escapeHtml(nf.nf_error)}</div>` : ''}
      </div>
      <div style="display: flex; gap: 0.45rem; flex-wrap: wrap; align-items: center;">
        ${nf.nf_url ? `<a href="${escapeHtml(nf.nf_url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="background: #16a34a; border: 1px solid #15803d; color: #fff; font-weight: 700; text-decoration: none;">Abrir DANFE (PDF) ↗</a>` : ''}
        ${nf.nf_xml_url ? `<a href="${escapeHtml(nf.nf_xml_url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="background: #fff; border: 1px solid #cbd5e1; color: #334155; font-weight: 700; text-decoration: none;">XML ↗</a>` : ''}
        ${!isAuth && st !== 'cancelada' ? `<button type="button" class="btn btn-primary btn-sm" onclick="sendExistingBlingNfeToSefaz(${shipmentId})" style="background: #59338f; border: 1px solid #59338f; color: #fff; font-weight: 700;">Transmitir na SEFAZ</button>` : ''}
        <button type="button" class="btn btn-secondary btn-sm" onclick="syncBlingNfeStatus(${shipmentId})" style="background: #fff; border: 1px solid #cbd5e1; color: #334155; font-weight: 700;">Atualizar Status NF</button>
      </div>
    </div>
  `;
  box.classList.remove('hidden');
}

function copyBlingNfKey(key) {
  if (!key) return;
  navigator.clipboard?.writeText(key).then(() => {
    if (typeof showToast === 'function') showToast('Chave NF-e de 44 dígitos copiada!', 'success');
  }).catch(() => {});
}
window.copyBlingNfKey = copyBlingNfKey;

async function openBlingNfeModal(shipmentId) {
  if (currentRole !== 'admin') {
    if (typeof showToast === 'function') showToast('Acesso restrito ao administrador.', 'warning');
    return;
  }

  document.getElementById('bling-nfe-shipment-id').value = String(shipmentId);
  document.getElementById('bling-nfe-loading')?.classList.remove('hidden');
  document.getElementById('bling-nfe-body')?.classList.add('hidden');
  openModal('modal-bling-nfe');

  try {
    const res = await fetch(`/api/bling/shipments/${shipmentId}/preview`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao carregar dados da remessa para NF-e.');

    currentBlingModalPreview = data;

    const titleEl = document.getElementById('bling-nfe-modal-title');
    const subEl = document.getElementById('bling-nfe-modal-subtitle');
    if (titleEl) {
      titleEl.textContent = `Emitir NF-e de Remessa de Brinde — ${data.shipment.code}`;
    }
    if (subEl) {
      subEl.textContent = `Cliente: ${data.shipment.client_name || 'Personaliza Brindes'} • Destino: ${data.draft.address.city || ''}/${data.draft.address.state || ''} • ${data.shipment.total_volumes} vol. (${Number(data.shipment.total_weight || 0).toFixed(2)} kg)`;
    }

    // Mostrar NF existente se houver
    renderBlingExistingNfBox(data.existing_nf, shipmentId);

    // Se já autorizada, esconder botões de criar nova por padrão para evitar duplicidade acidental
    const isAlreadyAuth = Boolean(data.existing_nf && data.existing_nf.nf_status === 'autorizada');
    const emitActionsEl = document.getElementById('bling-nfe-emit-actions');
    const formSectionEl = document.getElementById('bling-nfe-form-section');
    if (emitActionsEl) emitActionsEl.style.display = isAlreadyAuth ? 'none' : 'flex';
    if (formSectionEl) formSectionEl.style.display = isAlreadyAuth ? 'none' : 'block';

    // Alertas
    const warnEl = document.getElementById('bling-nfe-warnings');
    if (warnEl) {
      if (!isAlreadyAuth && Array.isArray(data.warnings) && data.warnings.length > 0) {
        warnEl.innerHTML = '<strong>Atenção antes de transmitir:</strong><ul style="margin: 0.3rem 0 0 1.1rem; padding: 0;">' +
          data.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('') +
          '</ul>';
        warnEl.classList.remove('hidden');
      } else {
        warnEl.classList.add('hidden');
        warnEl.innerHTML = '';
      }
    }

    // Preencher Destinatário e Endereço
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
    setVal('bling-nfe-rec-name', data.draft.recipient.name);
    setVal('bling-nfe-rec-doc', data.draft.recipient.document);
    setVal('bling-nfe-rec-ind-ie', String(data.draft.recipient.indicador_ie ?? 9));
    setVal('bling-nfe-rec-ie', data.draft.recipient.ie);
    toggleBlingIeField();
    setVal('bling-nfe-rec-phone', data.draft.recipient.phone);
    setVal('bling-nfe-rec-email', data.draft.recipient.email);

    setVal('bling-nfe-addr-cep', data.draft.address.cep);
    setVal('bling-nfe-addr-street', data.draft.address.street);
    setVal('bling-nfe-addr-number', data.draft.address.number);
    setVal('bling-nfe-addr-neighborhood', data.draft.address.neighborhood);
    setVal('bling-nfe-addr-complement', data.draft.address.complement);
    setVal('bling-nfe-addr-city', data.draft.address.city);
    setVal('bling-nfe-addr-state', data.draft.address.state);

    // Preencher Itens editáveis
    const tbody = document.getElementById('bling-nfe-items-tbody');
    if (tbody) {
      tbody.innerHTML = (data.draft.items || []).map((it, idx) => `
        <tr data-item-idx="${idx}" data-product-id="${it.product_id || ''}" data-sku="${escapeHtml(it.sku)}" data-unit="${escapeHtml(it.unit || 'UN')}" data-origin="${it.origin ?? 0}" style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 0.45rem 0.5rem;">
            <div style="font-weight: 700; color: #0f172a;">${escapeHtml(it.name)}</div>
            <div style="font-size: 0.71rem; color: #64748b; font-family: monospace;">SKU: ${escapeHtml(it.sku)}</div>
            <input type="hidden" class="bling-item-name" value="${escapeHtml(it.name)}">
          </td>
          <td style="padding: 0.45rem 0.5rem;">
            <input type="number" class="bling-item-qty" min="1" value="${it.quantity}" oninput="recalcBlingNfeTotal()" style="width: 58px; height: 32px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 0.35rem; font-size: 0.78rem;">
          </td>
          <td style="padding: 0.45rem 0.5rem;">
            <input type="text" class="bling-item-ncm" maxlength="10" value="${escapeHtml(it.ncm || '')}" placeholder="3926.90.90" style="width: 108px; height: 32px; border: 1px solid ${it.has_product_ncm ? '#cbd5e1' : '#f59e0b'}; border-radius: 6px; padding: 0 0.4rem; font-family: monospace; font-size: 0.78rem;">
          </td>
          <td style="padding: 0.45rem 0.5rem;">
            <input type="number" class="bling-item-val" step="0.01" min="0.01" value="${Number(it.unit_value || 10).toFixed(2)}" oninput="recalcBlingNfeTotal()" style="width: 95px; height: 32px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 0.4rem; font-size: 0.78rem;">
          </td>
          <td class="bling-item-sub" style="padding: 0.45rem 0.5rem; text-align: right; font-weight: 700; color: #0f172a;">R$ 0,00</td>
        </tr>
      `).join('');
      recalcBlingNfeTotal();
    }

    setVal('bling-nfe-frete-conta', String(data.draft.transport.frete_por_conta ?? 0));
    setVal('bling-nfe-carrier', data.draft.transport.carrier_name);
    setVal('bling-nfe-obs', data.draft.observations);

    await populateBlingModalNaturezas(false, data.draft.natureza_operacao_id);

    document.getElementById('bling-nfe-loading')?.classList.add('hidden');
    document.getElementById('bling-nfe-body')?.classList.remove('hidden');
  } catch (err) {
    closeModal('modal-bling-nfe');
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  }
}
window.openBlingNfeModal = openBlingNfeModal;

async function submitBlingNfeEmission(transmitToSefaz = true) {
  const shipmentId = parseInt(document.getElementById('bling-nfe-shipment-id')?.value, 10);
  if (!shipmentId) return;

  const btnDraft = document.getElementById('btn-bling-create-draft');
  const btnEmit = document.getElementById('btn-bling-emit-sefaz');
  if (btnDraft) btnDraft.disabled = true;
  if (btnEmit) {
    btnEmit.disabled = true;
    btnEmit.textContent = transmitToSefaz ? 'Transmitindo na SEFAZ...' : 'Salvando Rascunho...';
  }

  try {
    const items = [];
    document.querySelectorAll('#bling-nfe-items-tbody tr[data-item-idx]').forEach(tr => {
      items.push({
        product_id: tr.dataset.productId ? parseInt(tr.dataset.productId, 10) : null,
        sku: tr.dataset.sku || '',
        name: tr.querySelector('.bling-item-name')?.value || '',
        unit: tr.dataset.unit || 'UN',
        origin: parseInt(tr.dataset.origin || '0', 10) || 0,
        quantity: parseInt(tr.querySelector('.bling-item-qty')?.value, 10) || 1,
        ncm: (tr.querySelector('.bling-item-ncm')?.value || '').trim(),
        unit_value: parseFloat(tr.querySelector('.bling-item-val')?.value) || 0
      });
    });

    const payload = {
      transmit: Boolean(transmitToSefaz),
      save_back: Boolean(document.getElementById('bling-nfe-save-back')?.checked),
      natureza_operacao_id: document.getElementById('bling-nfe-natureza')?.value || '',
      recipient: {
        name: (document.getElementById('bling-nfe-rec-name')?.value || '').trim(),
        document: (document.getElementById('bling-nfe-rec-doc')?.value || '').trim(),
        indicador_ie: parseInt(document.getElementById('bling-nfe-rec-ind-ie')?.value, 10) || 9,
        ie: (document.getElementById('bling-nfe-rec-ie')?.value || '').trim(),
        phone: (document.getElementById('bling-nfe-rec-phone')?.value || '').trim(),
        email: (document.getElementById('bling-nfe-rec-email')?.value || '').trim()
      },
      address: {
        cep: (document.getElementById('bling-nfe-addr-cep')?.value || '').trim(),
        street: (document.getElementById('bling-nfe-addr-street')?.value || '').trim(),
        number: (document.getElementById('bling-nfe-addr-number')?.value || '').trim(),
        neighborhood: (document.getElementById('bling-nfe-addr-neighborhood')?.value || '').trim(),
        complement: (document.getElementById('bling-nfe-addr-complement')?.value || '').trim(),
        city: (document.getElementById('bling-nfe-addr-city')?.value || '').trim(),
        state: (document.getElementById('bling-nfe-addr-state')?.value || '').trim().toUpperCase()
      },
      transport: {
        frete_por_conta: parseInt(document.getElementById('bling-nfe-frete-conta')?.value, 10) || 0,
        carrier_name: (document.getElementById('bling-nfe-carrier')?.value || '').trim(),
        total_volumes: currentBlingModalPreview?.shipment?.total_volumes || 1,
        total_weight: currentBlingModalPreview?.shipment?.total_weight || 0.3
      },
      items,
      observations: (document.getElementById('bling-nfe-obs')?.value || '').trim()
    };

    const res = await fetch(`/api/bling/shipments/${shipmentId}/emit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao emitir NF-e no Bling.');

    if (typeof showToast === 'function') {
      showToast(data.message || 'NF-e processada no Bling!', data.partial_warning ? 'warning' : 'success');
    }

    if (data.nf) {
      renderBlingExistingNfBox({
        bling_nfe_id: data.nf.bling_nfe_id,
        nf_number: data.nf.nf_number,
        nf_serie: data.nf.nf_serie,
        nf_key: data.nf.nf_key,
        nf_url: data.nf.nf_url,
        nf_xml_url: data.nf.nf_xml_url,
        nf_status: data.nf.nf_status,
        nf_error: data.partial_warning || ''
      }, shipmentId);

      if (data.nf.nf_status === 'autorizada') {
        const emitActionsEl = document.getElementById('bling-nfe-emit-actions');
        const formSectionEl = document.getElementById('bling-nfe-form-section');
        if (emitActionsEl) emitActionsEl.style.display = 'none';
        if (formSectionEl) formSectionEl.style.display = 'none';
      }
    }

    if (typeof loadShipments === 'function') loadShipments();
    if (typeof loadProducts === 'function') loadProducts();
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  } finally {
    if (btnDraft) btnDraft.disabled = false;
    if (btnEmit) {
      btnEmit.disabled = false;
      btnEmit.textContent = 'Emitir e Transmitir na SEFAZ';
    }
  }
}
window.submitBlingNfeEmission = submitBlingNfeEmission;

async function sendExistingBlingNfeToSefaz(shipmentId) {
  try {
    if (typeof showToast === 'function') showToast('Transmitindo NF-e para a SEFAZ via Bling...', 'info');
    const res = await fetch(`/api/bling/shipments/${shipmentId}/send-sefaz`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      if (data.nf) renderBlingExistingNfBox({ ...data.nf, nf_error: data.error }, shipmentId);
      throw new Error(data.error || 'Erro ao transmitir NF-e.');
    }
    if (typeof showToast === 'function') showToast(data.message || 'NF-e transmitida!', 'success');
    if (data.nf) {
      renderBlingExistingNfBox(data.nf, shipmentId);
      if (data.nf.nf_status === 'autorizada') {
        const emitActionsEl = document.getElementById('bling-nfe-emit-actions');
        const formSectionEl = document.getElementById('bling-nfe-form-section');
        if (emitActionsEl) emitActionsEl.style.display = 'none';
        if (formSectionEl) formSectionEl.style.display = 'none';
      }
    }
    if (typeof loadShipments === 'function') loadShipments();
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  }
}
window.sendExistingBlingNfeToSefaz = sendExistingBlingNfeToSefaz;

async function syncBlingNfeStatus(shipmentId) {
  try {
    const res = await fetch(`/api/bling/shipments/${shipmentId}/sync`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao sincronizar NF-e no Bling.');

    if (typeof showToast === 'function') showToast(data.message || 'NF-e atualizada!', 'success');
    if (data.nf) {
      renderBlingExistingNfBox(data.nf, shipmentId);
      if (data.nf.nf_status === 'autorizada') {
        const emitActionsEl = document.getElementById('bling-nfe-emit-actions');
        const formSectionEl = document.getElementById('bling-nfe-form-section');
        if (emitActionsEl) emitActionsEl.style.display = 'none';
        if (formSectionEl) formSectionEl.style.display = 'none';
      }
    }
    if (typeof loadShipments === 'function') loadShipments();
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  }
}
window.syncBlingNfeStatus = syncBlingNfeStatus;

async function clearApprovedClientNfs() {
  if (currentRole !== 'admin') {
    if (typeof showToast === 'function') showToast('Acesso restrito ao administrador.', 'warning');
    return;
  }

  const clientSelect = document.getElementById('filter-shipment-client');
  const clientVal = clientSelect ? clientSelect.value : 'all';
  const selectedIds = window.selectedShipmentIds ? Array.from(window.selectedShipmentIds) : [];

  let payload = {};
  let scopeLabel = '';

  if (clientVal && clientVal !== 'all') {
    payload = { client_id: parseInt(clientVal, 10) };
    const optText = clientSelect.options[clientSelect.selectedIndex]?.textContent || 'Cliente selecionado';
    scopeLabel = `do cliente "${optText.replace(/\s*\(\d+\)\s*$/, '').trim()}"`;
  } else if (selectedIds.length > 0) {
    payload = { shipment_ids: selectedIds };
    scopeLabel = `dentre as ${selectedIds.length} remessa(s) selecionada(s)`;
  } else {
    const msg = 'Selecione primeiro o cliente (ex: Banlek) no filtro de clientes acima — ou marque as remessas desejadas — para limpar as NFs aprovadas.';
    if (typeof showToast === 'function') showToast(msg, 'warning');
    else alert(msg);
    return;
  }

  const btn = document.getElementById('btn-clear-approved-nfs');
  if (btn) btn.disabled = true;

  try {
    // 1. Pré-visualização segura (dry_run) para mostrar a quantidade exata antes de apagar
    const previewRes = await fetch('/api/bling/shipments/clear-nf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, dry_run: true })
    });
    const preview = await previewRes.json();
    if (!previewRes.ok) throw new Error(preview.error || 'Erro ao consultar remessas para limpeza.');

    if (!preview.count || preview.count === 0) {
      const msg = `Nenhuma remessa aprovada ${scopeLabel} possui NF anexada no momento (${preview.skipped_open || 0} em aberto/aprovação preservada(s)).`;
      if (typeof showToast === 'function') showToast(msg, 'info');
      else alert(msg);
      return;
    }

    const sampleStr = Array.isArray(preview.sample_codes) && preview.sample_codes.length > 0
      ? `\nExemplos: ${preview.sample_codes.join(', ')}${preview.count > preview.sample_codes.length ? '...' : ''}`
      : '';

    const confirmed = confirm(
      `Encontradas ${preview.count} remessa(s) APROVADA(S) ${scopeLabel} com anexo/dados de NF.${sampleStr}\n\n` +
      `• Pulando automaticamente: ${preview.skipped_open || 0} remessa(s) "Em aberto (em aprovação)" e todas as canceladas.\n` +
      `• Mantém intactos: status, rastreio, etiquetas do Melhor Envio, valores e boletos.\n` +
      `• Não emite nenhuma NF-e nova no Bling.\n\n` +
      `Confirma limpar os anexos de NF dessas ${preview.count} remessa(s)?`
    );
    if (!confirmed) return;

    // 2. Executar limpeza
    const runRes = await fetch('/api/bling/shipments/clear-nf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, dry_run: false })
    });
    const runData = await runRes.json();
    if (!runRes.ok) throw new Error(runData.error || 'Erro ao limpar NFs.');

    if (typeof showToast === 'function') showToast(runData.message || 'NFs removidas com sucesso!', 'success');
    if (typeof loadShipments === 'function') await loadShipments();
    if (typeof loadBillingData === 'function') loadBillingData();
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.clearApprovedClientNfs = clearApprovedClientNfs;


// ==========================================================================
// 10. LANÇAMENTO DE ESTOQUE (ENTRADA / COMPENSAÇÃO DE SALDO NEGATIVO)
// ==========================================================================

async function openStockEntryModal(productId) {
  if (currentRole !== 'admin') {
    if (typeof showToast === 'function') showToast('Acesso restrito ao administrador.', 'warning');
    return;
  }

  let prod = (cachedProducts || []).find(p => Number(p.id) === Number(productId));
  if (!prod) {
    try {
      const res = await fetch('/api/products');
      if (res.ok) {
        const list = await res.json();
        cachedProducts = Array.isArray(list) ? list : [];
        prod = cachedProducts.find(p => Number(p.id) === Number(productId));
      }
    } catch (_) {}
  }

  if (!prod) {
    if (typeof showToast === 'function') showToast('Produto não encontrado.', 'error');
    return;
  }

  const currentStock = Number(prod.stock_qty) || 0;
  document.getElementById('stock-entry-product-id').value = String(prod.id);
  document.getElementById('stock-entry-current-raw').value = String(currentStock);

  const subEl = document.getElementById('stock-entry-product-subtitle');
  if (subEl) subEl.textContent = `${prod.name} (SKU: ${prod.code})`;

  const currDisp = document.getElementById('stock-entry-current-display');
  if (currDisp) {
    currDisp.textContent = `${currentStock} un`;
    currDisp.style.color = currentStock <= 0 ? '#dc2626' : '#0f172a';
  }

  const qtyInput = document.getElementById('stock-entry-qty');
  const notesInput = document.getElementById('stock-entry-notes');
  if (qtyInput) qtyInput.value = '';
  if (notesInput) notesInput.value = '';

  updateStockEntryPreview();
  openModal('modal-stock-entry');
  setTimeout(() => qtyInput?.focus(), 60);

  // Carregar histórico recente de lançamentos
  const histEl = document.getElementById('stock-entry-history-list');
  if (histEl) {
    histEl.innerHTML = 'Carregando histórico...';
    try {
      const mRes = await fetch(`/api/products/${prod.id}/stock-movements`);
      const mData = await mRes.json();
      const list = Array.isArray(mData.movements) ? mData.movements : [];
      if (list.length === 0) {
        histEl.innerHTML = '<div style="color:#94a3b8; font-size:0.76rem;">Nenhum lançamento registrado ainda para este produto.</div>';
      } else {
        histEl.innerHTML = list.map(m => {
          const sign = Number(m.quantity_delta) > 0 ? `+${m.quantity_delta}` : `${m.quantity_delta}`;
          const color = Number(m.quantity_delta) > 0 ? '#15803d' : '#dc2626';
          const dt = formatServerDateTime(m.created_at, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }, '');
          return `
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; padding:0.35rem 0; border-bottom:1px dashed #e2e8f0;">
              <div>
                <strong style="color:${color};">${sign} un</strong>
                <span style="color:#64748b;">(${m.previous_stock} → <strong>${m.new_stock}</strong>)</span>
                ${m.notes ? `<div style="font-size:0.73rem; color:#475569;">${escapeHtml(m.notes)}</div>` : ''}
              </div>
              <span style="font-size:0.71rem; color:#94a3b8; white-space:nowrap;">${escapeHtml(dt)}</span>
            </div>
          `;
        }).join('');
      }
    } catch (_) {
      histEl.innerHTML = '<div style="color:#94a3b8;">Não foi possível carregar o histórico.</div>';
    }
  }
}
window.openStockEntryModal = openStockEntryModal;

function openStockEntryFromProductForm() {
  const idVal = document.getElementById('modal-product-id')?.value;
  if (idVal) openStockEntryModal(parseInt(idVal, 10));
}
window.openStockEntryFromProductForm = openStockEntryFromProductForm;

function updateStockEntryPreview() {
  const curr = parseInt(document.getElementById('stock-entry-current-raw')?.value || '0', 10) || 0;
  const rawDelta = document.getElementById('stock-entry-qty')?.value;
  const delta = parseInt(rawDelta, 10);
  const validDelta = isNaN(delta) ? 0 : delta;
  const nextVal = curr + validDelta;

  const deltaEl = document.getElementById('stock-entry-delta-display');
  const newEl = document.getElementById('stock-entry-new-display');

  if (deltaEl) {
    deltaEl.textContent = `${validDelta >= 0 ? '+' : ''}${validDelta} un`;
    deltaEl.style.color = validDelta < 0 ? '#dc2626' : '#15803d';
  }
  if (newEl) {
    newEl.textContent = `${nextVal} un`;
    newEl.style.color = nextVal <= 0 ? '#dc2626' : '#59338f';
  }
}
window.updateStockEntryPreview = updateStockEntryPreview;

async function submitStockEntryForm(event) {
  event.preventDefault();
  const productId = parseInt(document.getElementById('stock-entry-product-id')?.value, 10);
  const quantity = parseInt(document.getElementById('stock-entry-qty')?.value, 10);
  const notes = (document.getElementById('stock-entry-notes')?.value || '').trim();
  const btn = document.getElementById('btn-submit-stock-entry');

  if (!productId || isNaN(quantity) || quantity === 0) {
    if (typeof showToast === 'function') showToast('Informe uma quantidade válida diferente de zero.', 'warning');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Lançando...';
  }

  try {
    const res = await fetch(`/api/products/${productId}/stock-entry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity, notes })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro ao lançar estoque.');

    if (typeof showToast === 'function') {
      showToast(data.message || 'Estoque lançado com sucesso!', 'success');
    }

    // Se o formulário de edição deste mesmo produto estiver aberto, atualiza o campo na hora
    const editingProdId = document.getElementById('modal-product-id')?.value;
    if (editingProdId && Number(editingProdId) === Number(productId)) {
      const stockInput = document.getElementById('prod-stock-qty');
      if (stockInput) stockInput.value = String(data.new_stock);
    }

    closeModal('modal-stock-entry');
    if (typeof loadProducts === 'function') await loadProducts();
    if (typeof activeManagingClientId !== 'undefined' && activeManagingClientId && typeof loadClientProducts === 'function') {
      await loadClientProducts(activeManagingClientId);
    }
    if (typeof loadIntegrationsPanel === 'function' && !document.getElementById('tab-integrations')?.classList.contains('hidden')) {
      loadIntegrationsPanel(activeIntegrationClientId);
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message, 'error');
    else alert(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Confirmar Lançamento';
    }
  }
}
window.submitStockEntryForm = submitStockEntryForm;
