const SUPABASE_URL = 'https://swrbofbmhcbkfljtfnio.supabase.co';
const SUPABASE_KEY = 'sb_publishable_QNkOQUseQHafZoc7ra_Iuw_-lB9xcT3';
const DOMINIO = '@epad.edu.pt';
const N_EXERCICIOS = 10;

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);

let modoRegisto = false;
let sessao = null;
let ehProfessor = false;

function msg(texto, erro = false) {
  $('auth-msg').textContent = texto;
  $('auth-msg').style.color = erro ? '#c0392b' : '#1a8f3c';
}

$('toggle-mode').addEventListener('click', (e) => {
  e.preventDefault();
  modoRegisto = !modoRegisto;
  $('auth-title').textContent = modoRegisto ? 'Registo de aluno' : 'Iniciar sessão';
  $('auth-submit').textContent = modoRegisto ? 'Registar' : 'Entrar';
  $('nome-label').hidden = !modoRegisto;
  $('nome').required = modoRegisto;
  $('toggle-mode').textContent = modoRegisto ? 'Já tens conta? Inicia sessão' : 'Ainda não tens conta? Regista-te';
  msg('');
});

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('email').value.trim().toLowerCase();
  const password = $('password').value;
  msg('');

  if (modoRegisto) {
    if (!email.endsWith(DOMINIO)) {
      return msg('Só são aceites e-mails ' + DOMINIO, true);
    }
    const { error } = await db.auth.signUp({
      email,
      password,
      options: {
        data: { nome: $('nome').value.trim() },
        emailRedirectTo: window.location.href.split('#')[0],
      },
    });
    if (error) return msg(error.message, true);
    return msg('Registo feito. Confirma o teu e-mail através da ligação que enviámos e depois inicia sessão.');
  }

  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) return msg(error.message, true);
});

$('logout').addEventListener('click', () => db.auth.signOut());

db.auth.onAuthStateChange((_evento, session) => {
  sessao = session;
  setTimeout(atualizarVista, 0);
});

async function atualizarVista() {
  const autenticado = !!sessao;
  $('auth').hidden = autenticado;
  $('dashboard').hidden = !autenticado;
  $('user-bar').hidden = !autenticado;
  if (!autenticado) {
    $('tabela').querySelector('tbody').replaceChildren();
    return;
  }

  const email = (sessao.user.email || '').toLowerCase();
  const { data: prof } = await db.rpc('ex_is_professor');
  ehProfessor = prof === true;

  if (!ehProfessor && !email.endsWith(DOMINIO)) {
    await db.auth.signOut();
    return msg('Só são aceites e-mails ' + DOMINIO, true);
  }

  $('user-info').textContent = (ehProfessor ? 'Professor: ' : 'Aluno: ') + email;
  $('role-info').textContent = ehProfessor
    ? 'Como professor, podes marcar ou desmarcar exercícios de qualquer aluno.'
    : 'Marca os exercícios que já resolveste (apenas na tua linha).';
  await carregarTabela();
}

async function carregarTabela() {
  const [alunosRes, progRes] = await Promise.all([
    db.from('ex_alunos').select('id, nome').order('nome'),
    db.from('ex_progresso').select('aluno_id, exercicio'),
  ]);
  if (alunosRes.error || progRes.error) {
    $('role-info').textContent = 'Erro ao carregar dados: ' + (alunosRes.error || progRes.error).message;
    return;
  }

  const feitos = new Map();
  progRes.data.forEach((p) => {
    if (!feitos.has(p.aluno_id)) feitos.set(p.aluno_id, new Set());
    feitos.get(p.aluno_id).add(p.exercicio);
  });

  const thead = $('tabela').querySelector('thead');
  const tbody = $('tabela').querySelector('tbody');
  const cab = document.createElement('tr');
  ['Aluno', ...Array.from({ length: N_EXERCICIOS }, (_, i) => 'Ex. ' + (i + 1)), 'Feitos', 'Em falta']
    .forEach((t) => {
      const th = document.createElement('th');
      th.textContent = t;
      cab.appendChild(th);
    });
  thead.replaceChildren(cab);

  const linhas = alunosRes.data.map((aluno) => {
    const meu = aluno.id === sessao.user.id;
    const set = feitos.get(aluno.id) || new Set();
    const tr = document.createElement('tr');
    if (meu) tr.className = 'meu';

    const tdNome = document.createElement('td');
    tdNome.textContent = aluno.nome;
    tr.appendChild(tdNome);

    for (let n = 1; n <= N_EXERCICIOS; n++) {
      const td = document.createElement('td');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = set.has(n);
      cb.disabled = !(meu || ehProfessor);
      cb.setAttribute('aria-label', aluno.nome + ' exercício ' + n);
      cb.addEventListener('change', () => alternar(aluno.id, n, cb));
      td.appendChild(cb);
      tr.appendChild(td);
    }

    const tdFeitos = document.createElement('td');
    tdFeitos.textContent = set.size + '/' + N_EXERCICIOS;
    tdFeitos.className = 'feito';
    const tdFalta = document.createElement('td');
    const faltam = [];
    for (let n = 1; n <= N_EXERCICIOS; n++) if (!set.has(n)) faltam.push(n);
    tdFalta.textContent = faltam.length ? faltam.join(', ') : '—';
    tdFalta.className = 'falta';
    tr.append(tdFeitos, tdFalta);
    return tr;
  });
  tbody.replaceChildren(...linhas);
}

async function alternar(alunoId, exercicio, cb) {
  cb.disabled = true;
  const q = cb.checked
    ? db.from('ex_progresso').insert({ aluno_id: alunoId, exercicio })
    : db.from('ex_progresso').delete().eq('aluno_id', alunoId).eq('exercicio', exercicio);
  const { error } = await q;
  if (error) {
    cb.checked = !cb.checked;
    alert('Não foi possível guardar: ' + error.message);
  }
  cb.disabled = false;
  await carregarTabela();
}

db.auth.getSession().then(({ data }) => {
  sessao = data.session;
  atualizarVista();
});
