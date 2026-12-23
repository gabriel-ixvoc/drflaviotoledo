/* Contato em etapas (partial contato-etapas.html, página /consultorios/).
   Os três passos montam a mensagem no navegador e o link abre o WhatsApp da unidade escolhida (FT.wa, do main.js).
   A prévia mostra o texto exato do link (aria-live). Nada é enviado ao site nem guardado.
   Contrato do carregador do main.js: export default function init(el).
   O formulário mora num details.cond fechado (#mensagem); el é o contêiner de fora, para o main.js montar perto da tela
   mesmo com o details fechado. Com ?regiao= no endereço, a opção vem marcada e o details abre. */

const NA = {
  ombro: 'no ombro', cotovelo: 'no cotovelo', joelho: 'no joelho', quadril: 'no quadril', coluna: 'na coluna',
  mao: 'na mão ou no punho', tornozelo: 'no tornozelo ou no pé', outro: 'em outro lugar',
};
/* ?regiao= aceita as chaves dos chips e os nomes das páginas e do Onde dói (punho, mao-e-punho, tornozelo-e-pe, pe) */
const ALIAS = { punho: 'mao', 'mao-e-punho': 'mao', 'tornozelo-e-pe': 'tornozelo', pe: 'tornozelo', 'outro-lugar': 'outro' };
const UN = {
  alphaville: 'Vai para o WhatsApp de Alphaville e Jardins: (11) 99465-4185.',
  jardins: 'Vai para o WhatsApp de Alphaville e Jardins: (11) 99465-4185.',
  vila: 'Vai para o WhatsApp da Vila Clementino: (11) 98484-2230.',
};

export default function init(el) {
  const FT = window.FT;
  const form = el.querySelector('[data-ct-form]');
  if (!FT || !form) return;
  const out = form.querySelector('[data-ct-msg]');
  const para = form.querySelector('[data-ct-para]');
  const send = form.querySelector('[data-ct-send]');
  const val = (n) => {
    const f = form.elements[n];
    return ((f && f.value) || '').trim().replace(/\s+/g, ' ');
  };

  const chave = (new URLSearchParams(location.search).get('regiao') || '')
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const k = ALIAS[chave] || chave;
  const pre = NA[k] && form.querySelector(`input[name="regiao"][value="${k}"]`);
  if (pre) {
    pre.checked = true;
    const det = form.closest('details');
    if (det) det.open = true;
  }

  /* a mensagem não termina em ponto: FT.wa troca {u} por "em Alphaville" etc. e fecha a frase */
  const texto = () => {
    const nome = val('nome'), regiao = val('regiao'), tempo = val('tempo'), exames = val('exames');
    let mais = val('queixa');
    const partes = ['Olá!'];
    if (nome) partes.push(`Meu nome é ${nome}.`);
    if (regiao) partes.push(`Sinto dor ${NA[regiao]}${tempo ? ' ' + tempo : ''}.`);
    else if (tempo) partes.push(`Sinto dor ${tempo}.`);
    if (exames === 'sim') partes.push('Tenho exames para levar.');
    if (exames === 'nao') partes.push('Ainda não fiz exames.');
    if (mais) { if (!/[.!?…]$/.test(mais)) mais += '.'; partes.push(mais); }
    partes.push('Gostaria de agendar uma consulta com o Dr. Flávio Toledo {u}');
    return partes.join(' ');
  };
  const atualizar = () => {
    const u = val('unidade'), msg = texto();
    if (UN[u]) {
      send.href = FT.wa(u, msg);
      out.textContent = decodeURIComponent(send.href.split('?text=')[1]);
      para.textContent = UN[u];
    } else {
      send.href = FT.wa('alphaville', msg);
      out.textContent = msg.replace(' {u}', '.');
      para.textContent = 'Escolha o consultório para definir o WhatsApp.';
    }
  };

  const ERROS = { regiao: 'ct-erro-regiao', nome: 'ct-erro-nome', unidade: 'ct-erro-unidade' };
  const erro = (campo, on) => {
    form.querySelector('#' + ERROS[campo]).hidden = !on;
    const alvo = campo === 'nome' ? [form.elements.nome] : form.querySelectorAll(`input[name="${campo}"]`);
    alvo.forEach((i) => (on ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid')));
    const g = form.querySelector(`[data-ct-grupo="${campo}"]`);
    if (g) g.classList.toggle('is-erro', on);
  };
  /* o foco vai para o primeiro campo que falta, na ordem da página */
  const valido = () => {
    const falta = ['regiao', 'nome', 'unidade'].filter((c) => !val(c));
    ['regiao', 'nome', 'unidade'].forEach((c) => erro(c, falta.includes(c)));
    if (!falta.length) return true;
    const c = falta[0];
    const f = c === 'nome' ? form.elements.nome : form.querySelector(`input[name="${c}"]`);
    f.focus();
    if (c !== 'nome') f.closest('fieldset').scrollIntoView({ block: 'center', behavior: FT.reduce ? 'auto' : 'smooth' });
    return false;
  };

  /* ao digitar, a prévia espera uma pausa curta para o leitor de tela não anunciar letra por letra */
  let t = 0;
  form.addEventListener('change', (e) => {
    if (ERROS[e.target.name] && val(e.target.name)) erro(e.target.name, false);
    clearTimeout(t); atualizar();
  });
  form.addEventListener('input', (e) => {
    if (e.target.type === 'radio') return;
    if (e.target.name === 'nome' && val('nome')) erro('nome', false);
    clearTimeout(t); t = setTimeout(atualizar, 450);
  });
  send.addEventListener('click', (e) => {
    clearTimeout(t); atualizar();
    if (!valido()) e.preventDefault();
  });
  /* Enter no campo do nome: mesma conferência e, se estiver tudo certo, abre o link */
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(t); atualizar();
    if (valido()) send.click();
  });

  atualizar();
  el.classList.add('is-ready');
}
