const SUPABASE_URL = 'https://rtgtjkaqxjshmzuffwek.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_X4ouSHnyGyh7_lWlULMGdw_zKSmr-yW';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let reports = [];

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => (t.style.display = 'none'), 3500);
}

function dateLabel(d) {
  const x = new Date(d);
  return isNaN(x) ? 'Date not set' : x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function iconFor(cat) {
  return { Electronics: '🎧', 'Books & Stationery': '📓', 'IDs & Cards': '🪪', Bags: '🎒', Accessories: '🧴', Keys: '🔑', Other: '📦' }[cat] || '📦';
}

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function card(r) {
  const status = r.status || (r.type === 'Lost' ? 'Open' : 'Available');
  return `<article class="item-card">
    <div class="item-photo">${r.photo_url ? `<img src="${escapeHtml(r.photo_url)}" alt="${escapeHtml(r.name)}">` : iconFor(r.category)}</div>
    <div class="item-body">
      <div class="item-top">
        <span class="pill ${r.type.toLowerCase()}">${r.type}</span>
        <span class="pill ${status === 'Claim pending' ? 'pending' : status === 'Returned' ? 'claimed' : ''}">${escapeHtml(status)}</span>
      </div>
      <h3>${escapeHtml(r.name)}</h3>
      <p>${escapeHtml(r.description)}</p>
      <div class="meta"><span>📍 ${escapeHtml(r.location)}</span><span>· ${dateLabel(r.date)}</span></div>
      ${r.type === 'Found' && status === 'Available' ? `<div style="margin-top:13px"><button class="btn primary small" onclick="openClaim('${r.id}')">This is mine</button></div>` : ''}
    </div>
  </article>`;
}

async function fetchReports() {
  const { data, error } = await db.from('reports').select('*').order('created_at', { ascending: false });
  if (error) {
    showToast('Error loading reports.');
    console.error(error);
    return;
  }
  reports = data || [];
}

async function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === id));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.page === id));
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (id === 'home') { await fetchReports(); renderHome(); }
  if (id === 'browse') { await fetchReports(); renderBrowse(); }
  if (id === 'admin') { await checkAdminSession(); }
}

document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));

function renderHome() {
  document.getElementById('homeTotal').textContent = reports.length;
  document.getElementById('homeLost').textContent = reports.filter(r => r.type === 'Lost').length;
  document.getElementById('homeFound').textContent = reports.filter(r => r.type === 'Found').length;
  document.getElementById('recentCards').innerHTML =
    reports.slice(0, 3).map(card).join('') || '<div class="empty">No reports yet. Be the first to add one!</div>';
}

function renderBrowse() {
  const q = document.getElementById('searchInput').value.toLowerCase();
  const type = document.getElementById('typeFilter').value;
  const cat = document.getElementById('categoryFilter').value;
  const list = reports.filter(r =>
    (type === 'All' || r.type === type) &&
    (cat === 'All' || r.category === cat) &&
    [r.name, r.description, r.location].join(' ').toLowerCase().includes(q)
  );
  document.getElementById('browseCards').innerHTML =
    list.map(card).join('') || '<div class="empty">No matching items found.</div>';
}

['searchInput', 'typeFilter', 'categoryFilter'].forEach(id =>
  document.getElementById(id).addEventListener(id === 'searchInput' ? 'input' : 'change', renderBrowse)
);

document.querySelectorAll('.report-form').forEach(form =>
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Submitting...';

    const f = form.elements;
    const file = f.photo.files[0];
    let photo_url = '';

    try {
      if (file) {
        if (file.size > 5 * 1024 * 1024) throw new Error('Photo must be smaller than 5 MB.');
        const fileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
        const { error: uploadErr } = await db.storage.from('item-photos').upload(fileName, file);
        if (uploadErr) throw uploadErr;
        const { data: urlData } = db.storage.from('item-photos').getPublicUrl(fileName);
        photo_url = urlData.publicUrl;
      }

      const { error } = await db.from('reports').insert([{
        type: form.dataset.type,
        name: f.name.value.trim(),
        category: f.category.value,
        description: f.description.value.trim(),
        location: f.location.value.trim(),
        date: new Date(f.date.value).toISOString(),
        photo_url,
        status: form.dataset.type === 'Lost' ? 'Open' : 'Available'
      }]);

      if (error) throw error;
      form.reset();
      showToast('Report submitted successfully!');
      showPage('browse');
    } catch (err) {
      showToast(err.message || 'Failed to submit report.');
      console.error(err);
    } finally {
      btn.disabled = false;
      btn.textContent = form.dataset.type === 'Lost' ? 'Submit lost report' : 'Submit found report';
    }
  })
);

function openClaim(id) {
  document.getElementById('claimId').value = id;
  document.getElementById('claimModal').classList.add('open');
}

function closeClaim() {
  document.getElementById('claimModal').classList.remove('open');
  document.getElementById('claimForm').reset();
}

document.getElementById('claimForm').addEventListener('submit', async e => {
  e.preventDefault();
  const report_id = document.getElementById('claimId').value;
  const detail = document.getElementById('claimDetail').value.trim();
  const contact = document.getElementById('claimContact').value.trim();

  const { error } = await db.from('claims').insert([{ report_id, detail, contact }]);
  if (error) {
    showToast('Could not submit claim.');
    console.error(error);
    return;
  }
  closeClaim();
  showToast('Claim sent for admin verification!');
  await fetchReports();
  renderBrowse();
});

async function checkAdminSession() {
  const { data: { session } } = await db.auth.getSession();
  const loginBox = document.getElementById('adminLoginBox');
  const dashboard = document.getElementById('adminDashboard');

  if (session) {
    loginBox.style.display = 'none';
    dashboard.style.display = 'block';
    await renderAdmin();
  } else {
    loginBox.style.display = 'block';
    dashboard.style.display = 'none';
  }
}

document.getElementById('adminLoginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = document.getElementById('adminEmail').value.trim();
  const password = document.getElementById('adminPassword').value;
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    showToast('Invalid email or password.');
    return;
  }
  showToast('Logged in as Admin.');
  document.getElementById('adminLoginForm').reset();
  checkAdminSession();
});

async function adminLogout() {
  await db.auth.signOut();
  showToast('Logged out.');
  checkAdminSession();
}

async function renderAdmin() {
  await fetchReports();
  const { data: claimsData } = await db.from('claims').select('*').order('created_at', { ascending: false });
  const claimsByReport = {};
  (claimsData || []).forEach(c => {
    if (!claimsByReport[c.report_id]) claimsByReport[c.report_id] = [];
    claimsByReport[c.report_id].push(c);
  });

  document.getElementById('adminTotal').textContent = reports.length;
  document.getElementById('adminPending').textContent = reports.filter(r => r.status === 'Claim pending').length;
  document.getElementById('adminResolved').textContent = reports.filter(r => r.status === 'Returned').length;

  document.getElementById('adminRows').innerHTML = reports.map(r => {
    const itemClaims = claimsByReport[r.id] || [];
    const claimsHtml = itemClaims.length
      ? itemClaims.map(c => `<div style="margin-bottom:6px;padding:6px;background:#f8fbfd;border-radius:6px"><strong>Detail:</strong> ${escapeHtml(c.detail)}<br><span class="hint">Contact: ${escapeHtml(c.contact)}</span></div>`).join('')
      : '<span class="hint">No claims</span>';

    return `<tr>
      <td><strong>${escapeHtml(r.name)}</strong><br><span class="hint">${escapeHtml(r.category)} · ${dateLabel(r.date)}</span></td>
      <td>${r.type}</td>
      <td>${escapeHtml(r.location)}</td>
      <td>${claimsHtml}</td>
      <td>
        <select onchange="updateStatus('${r.id}', this.value)">
          ${['Open', 'Available', 'Claim pending', 'Returned', 'Closed'].map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td><button class="btn outline small" onclick="deleteReport('${r.id}')">Delete</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="6">No reports yet.</td></tr>';
}

async function updateStatus(id, status) {
  const { error } = await db.from('reports').update({ status }).eq('id', id);
  if (error) { showToast('Update failed.'); return; }
  showToast('Status updated.');
  renderAdmin();
}

async function deleteReport(id) {
  if (!confirm('Delete this report permanently?')) return;
  const { error } = await db.from('reports').delete().eq('id', id);
  if (error) { showToast('Delete failed.'); return; }
  showToast('Report deleted.');
  renderAdmin();
}

showPage('home');