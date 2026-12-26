const API = '/api';
const state = {
  token: localStorage.getItem('rms_token') || '',
  user: JSON.parse(localStorage.getItem('rms_user') || 'null'),
  authMode: 'login',
  menuPage: 1,
  ordersPage: 1,
  activities: [],
  menuCache: []
};

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data.errors?.[0]?.msg || data.message || 'Request failed';
    throw new Error(errMsg);
  }
  return data;
}

function syncRoleUI() {
  const authControls = document.getElementById('authControls');
  const isLoggedIn = Boolean(state.token && state.user);
  const isStaffOrAdmin = isLoggedIn && ['admin', 'staff'].includes(state.user.role);
  const isAdmin = isLoggedIn && state.user.role === 'admin';

  document.querySelectorAll('.auth-only').forEach((el) => el.classList.toggle('hidden', !isLoggedIn));
  document.querySelectorAll('.staff-only').forEach((el) => el.classList.toggle('hidden', !isStaffOrAdmin));
  document.querySelectorAll('.admin-only').forEach((el) => el.classList.toggle('hidden', !isAdmin));

  if (isLoggedIn) {
    authControls.innerHTML = `
      <span class="badge">${state.user.name} (${state.user.role})</span>
      <button id="logoutBtn" class="btn btn-secondary btn-sm">Logout</button>
    `;
    document.getElementById('logoutBtn').addEventListener('click', logout);
  } else {
    authControls.innerHTML = `<button id="openAuthBtn" class="btn btn-primary">Sign In / Register</button>`;
    document.getElementById('openAuthBtn').addEventListener('click', () => openModal('authModal'));
  }
}

function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

async function logout() {
  try { await apiFetch('/auth/logout', { method: 'POST' }); } catch (_) {}
  state.token = '';
  state.user = null;
  localStorage.removeItem('rms_token');
  localStorage.removeItem('rms_user');
  syncRoleUI();
  toast('Logged out.');
}

async function loadDashboard() {
  if (!state.token) {
    document.getElementById('activityTableBody').innerHTML =
      '<tr><td colspan="5" class="muted">Sign in to view live dashboard KPIs and audit logs.</td></tr>';
    return;
  }
  const data = await apiFetch('/dashboard/summary');
  document.getElementById('statRevenue').textContent = `$${data.stats.totalRevenue.toFixed(2)}`;
  document.getElementById('statOrders').textContent = data.stats.totalOrders;
  document.getElementById('statPending').textContent = data.stats.pendingOrders;
  document.getElementById('statDishes').textContent = `${data.stats.availableDishes}/${data.stats.totalDishes}`;
  state.activities = data.activities;
  renderActivities();
}

function renderActivities() {
  const q = document.getElementById('activitySearch').value.toLowerCase();
  const rows = state.activities.filter((a) =>
    `${a.actor_name} ${a.action} ${a.entity_type} ${a.details}`.toLowerCase().includes(q)
  );
  document.getElementById('activityTableBody').innerHTML = rows.length
    ? rows.map((a) => `
        <tr>
          <td>${new Date(a.created_at).toLocaleString()}</td>
          <td>${a.actor_name}</td>
          <td><span class="badge">${a.action}</span></td>
          <td>${a.entity_type}</td>
          <td>${a.details}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="muted">No matching activity.</td></tr>';
}

async function loadMenu() {
  const search = encodeURIComponent(document.getElementById('menuSearch').value.trim());
  const category = encodeURIComponent(document.getElementById('menuCategoryFilter').value);
  const availability = encodeURIComponent(document.getElementById('menuAvailFilter').value);
  const data = await apiFetch(
    `/menu?page=${state.menuPage}&limit=8&search=${search}&category=${category}&availability=${availability}`
  );
  state.menuCache = data.items;
  const isStaffOrAdmin = state.user && ['admin', 'staff'].includes(state.user.role);
  const isAdmin = state.user && state.user.role === 'admin';

  document.getElementById('menuGrid').innerHTML = data.items.length
    ? data.items.map((item) => `
        <article class="dish-card">
          <img class="dish-img" src="${item.image_url || 'https://placehold.co/400x240?text=BistroPulse'}" alt="${item.name}" />
          <div class="dish-body">
            <div class="dish-top">
              <strong>${item.name}</strong>
              <span class="dish-price">$${Number(item.price).toFixed(2)}</span>
            </div>
            <small class="muted">${item.category} &bull; ${item.is_available ? 'Available' : 'Sold Out'}</small>
            <p class="muted" style="font-size:13px">${item.description || ''}</p>
            ${isStaffOrAdmin ? `
              <div class="dish-actions">
                <button class="btn btn-secondary btn-sm" onclick="editDish(${item.id})">Edit</button>
                ${isAdmin ? `<button class="btn btn-danger btn-sm" onclick="deleteDish(${item.id})">Delete</button>` : ''}
              </div>
            ` : ''}
          </div>
        </article>
      `).join('')
    : '<p class="muted">No dishes found.</p>';

  renderPagination('menuPagination', data.pagination, (p) => { state.menuPage = p; loadMenu(); });
}

function editDish(id) {
  const item = state.menuCache.find((d) => d.id === id);
  if (!item) return;
  const form = document.getElementById('dishForm');
  document.getElementById('dishModalTitle').textContent = 'Edit Dish';
  form.id.value = item.id;
  form.name.value = item.name;
  form.category.value = item.category;
  form.price.value = item.price;
  form.description.value = item.description || '';
  form.is_available.checked = Boolean(item.is_available);
  openModal('dishModal');
}

async function deleteDish(id) {
  if (!confirm('Delete this dish?')) return;
  await apiFetch(`/menu/${id}`, { method: 'DELETE' });
  toast('Dish deleted.');
  loadMenu();
}

async function loadOrders() {
  if (!state.token) {
    document.getElementById('ordersTableBody').innerHTML =
      '<tr><td colspan="7" class="muted">Sign in to view and place orders.</td></tr>';
    return;
  }
  const search = encodeURIComponent(document.getElementById('orderSearch').value.trim());
  const status = encodeURIComponent(document.getElementById('orderStatusFilter').value);
  const data = await apiFetch(`/orders?page=${state.ordersPage}&limit=8&search=${search}&status=${status}`);
  const isStaffOrAdmin = ['admin', 'staff'].includes(state.user.role);
  const isAdmin = state.user.role === 'admin';

  document.getElementById('ordersTableBody').innerHTML = data.orders.length
    ? data.orders.map((o) => `
        <tr>
          <td><strong>${o.order_number}</strong></td>
          <td>${o.customer_name}</td>
          <td>${o.order_type}</td>
          <td>$${Number(o.total_amount).toFixed(2)}</td>
          <td><span class="badge badge-${o.status}">${o.status}</span></td>
          <td><span class="badge badge-${o.payment_status || 'pending'}">${o.payment_status || 'pending'}</span></td>
          <td>
            <button class="btn btn-primary btn-sm" onclick="openPayModal(${o.id}, '${o.order_number}', ${o.total_amount})">Pay</button>
            ${isStaffOrAdmin ? `
              <select class="input btn-sm" onchange="updateOrderStatus(${o.id}, this.value)">
                ${['pending','preparing','ready','completed','cancelled'].map((s) =>
                  `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`
                ).join('')}
              </select>
            ` : ''}
            ${isAdmin ? `<button class="btn btn-danger btn-sm" onclick="deleteOrder(${o.id})">Del</button>` : ''}
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="7" class="muted">No orders yet.</td></tr>';

  renderPagination('ordersPagination', data.pagination, (p) => { state.ordersPage = p; loadOrders(); });
}

function openPayModal(orderId, orderNumber, totalAmount) {
  const form = document.getElementById('paymentForm');
  form.order_id.value = orderId;
  document.getElementById('paymentSummary').textContent =
    `Order ${orderNumber} — Amount Due: $${Number(totalAmount).toFixed(2)}`;
  openModal('paymentModal');
}

async function updateOrderStatus(id, status) {
  await apiFetch(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
  toast(`Order updated to ${status}.`);
  loadOrders();
}

async function deleteOrder(id) {
  if (!confirm('Delete this order?')) return;
  await apiFetch(`/orders/${id}`, { method: 'DELETE' });
  toast('Order deleted.');
  loadOrders();
}

async function loadUsers() {
  if (!state.user || state.user.role !== 'admin') return;
  const data = await apiFetch('/dashboard/users');
  document.getElementById('usersTableBody').innerHTML = data.users.map((u) => `
    <tr>
      <td>${u.name}</td>
      <td>${u.email}</td>
      <td>
        <select class="input btn-sm" onchange="updateUserRole(${u.id}, this.value, ${u.is_active})">
          ${['customer','staff','admin'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
      </td>
      <td>${u.is_active ? 'Active' : 'Disabled'}</td>
      <td><button class="btn btn-secondary btn-sm" onclick="updateUserRole(${u.id}, '${u.role}', ${u.is_active ? 0 : 1})">Toggle</button></td>
    </tr>
  `).join('');
}

async function updateUserRole(id, role, is_active) {
  await apiFetch(`/dashboard/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role, is_active }) });
  toast('User updated.');
  loadUsers();
}

function renderPagination(containerId, pagination, onPage) {
  const el = document.getElementById(containerId);
  if (!pagination || pagination.totalPages <= 1) { el.innerHTML = ''; return; }
  let html = '';
  for (let p = 1; p <= pagination.totalPages; p++) {
    html += `<button class="btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}" data-p="${p}">${p}</button>`;
  }
  el.innerHTML = html;
  el.querySelectorAll('button').forEach((btn) =>
    btn.addEventListener('click', () => onPage(Number(btn.dataset.p)))
  );
}

// Event listeners
document.querySelectorAll('.close-btn').forEach((btn) =>
  btn.addEventListener('click', () => closeModal(btn.dataset.close))
);

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.section').forEach((s) => s.classList.remove('active'));
    btn.classList.add('active');
    const sec = btn.dataset.section;
    document.getElementById(`section-${sec}`).classList.add('active');
    if (sec === 'dashboard') loadDashboard();
    if (sec === 'menu') loadMenu();
    if (sec === 'orders') loadOrders();
    if (sec === 'users') loadUsers();
  });
});

document.getElementById('tabLogin').addEventListener('click', () => {
  state.authMode = 'login';
  document.getElementById('tabLogin').classList.add('active');
  document.getElementById('tabRegister').classList.remove('active');
  document.getElementById('registerNameGroup').classList.add('hidden');
  document.getElementById('authModalTitle').textContent = 'Sign In';
  document.getElementById('authSubmitBtn').textContent = 'Sign In';
});

document.getElementById('tabRegister').addEventListener('click', () => {
  state.authMode = 'register';
  document.getElementById('tabRegister').classList.add('active');
  document.getElementById('tabLogin').classList.remove('active');
  document.getElementById('registerNameGroup').classList.remove('hidden');
  document.getElementById('authModalTitle').textContent = 'Create Account';
  document.getElementById('authSubmitBtn').textContent = 'Register';
});

document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = Object.fromEntries(fd.entries());
  try {
    if (state.authMode === 'register') {
      await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
      toast('Registered! Please sign in.');
      document.getElementById('tabLogin').click();
    } else {
      const data = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify(payload) });
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('rms_token', data.token);
      localStorage.setItem('rms_user', JSON.stringify(data.user));
      closeModal('authModal');
      syncRoleUI();
      toast(`Welcome back, ${data.user.name}!`);
      loadDashboard();
    }
  } catch (err) { toast(err.message); }
});

document.getElementById('openCreateDishBtn').addEventListener('click', () => {
  const form = document.getElementById('dishForm');
  form.reset();
  form.id.value = '';
  form.is_available.checked = true;
  document.getElementById('dishModalTitle').textContent = 'Add Dish';
  openModal('dishModal');
});

document.getElementById('dishForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  fd.set('is_available', form.is_available.checked ? '1' : '0');
  const id = fd.get('id');
  try {
    if (id) {
      await apiFetch(`/menu/${id}`, { method: 'PUT', body: fd });
      toast('Dish updated.');
    } else {
      await apiFetch('/menu', { method: 'POST', body: fd });
      toast('Dish created.');
    }
    closeModal('dishModal');
    loadMenu();
  } catch (err) { toast(err.message); }
});

document.getElementById('openCreateOrderBtn').addEventListener('click', async () => {
  const data = await apiFetch('/menu?limit=50&availability=1');
  document.getElementById('orderDishSelect').innerHTML = data.items
    .map((d) => `<option value="${d.id}">${d.name} ($${Number(d.price).toFixed(2)})</option>`)
    .join('');
  openModal('orderModal');
});

document.getElementById('orderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = {
    order_type: fd.get('order_type'),
    table_number: fd.get('table_number') || null,
    notes: fd.get('notes') || '',
    items: [{
      menu_item_id: Number(document.getElementById('orderDishSelect').value),
      quantity: Number(document.getElementById('orderQtyInput').value)
    }]
  };
  try {
    await apiFetch('/orders', { method: 'POST', body: JSON.stringify(payload) });
    closeModal('orderModal');
    toast('Order placed & confirmation email sent.');
    loadOrders();
  } catch (err) { toast(err.message); }
});

document.getElementById('paymentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const payload = {
    order_id: Number(form.order_id.value),
    method: form.method.value,
    card_number: form.card_number.value,
    simulate_failure: form.simulate_failure.checked
  };
  try {
    const res = await apiFetch('/payments/mock-checkout', { method: 'POST', body: JSON.stringify(payload) });
    closeModal('paymentModal');
    toast(res.message);
    loadOrders();
    loadDashboard();
  } catch (err) { toast(err.message); }
});

['menuSearch', 'menuCategoryFilter', 'menuAvailFilter'].forEach((id) =>
  document.getElementById(id).addEventListener('input', () => { state.menuPage = 1; loadMenu(); })
);
['orderSearch', 'orderStatusFilter'].forEach((id) =>
  document.getElementById(id).addEventListener('input', () => { state.ordersPage = 1; loadOrders(); })
);
document.getElementById('activitySearch').addEventListener('input', renderActivities);
document.getElementById('refreshDashBtn').addEventListener('click', loadDashboard);

// Init
syncRoleUI();
loadDashboard().catch(() => {});
loadMenu().catch(() => {});
