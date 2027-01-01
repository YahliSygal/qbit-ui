const form = document.getElementById('login');
const problem = document.getElementById('problem');
const button = form.querySelector('button');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  problem.textContent = '';
  button.disabled = true;
  try {
    const r = await fetch('api/v2/auth/login', { method: 'POST', body: new URLSearchParams(new FormData(form)) });
    if (r.ok && (await r.text()).trim() === 'Ok.') return location.reload();
    problem.textContent = r.status === 403 ? 'Too many wrong tries. qBittorrent blocked this address for a while.'
      : r.ok ? 'Wrong username or password.' : `qBittorrent refused the login (error ${r.status}).`;
  } catch {
    problem.textContent = "Can't reach qBittorrent.";
  }
  button.disabled = false;
});
