// Painel de dezembro: edita tarefas.json e gera dados.enc.json (cifrado com a senha).
// Uso:
//   node painel.mjs gerar                          -> recifra o tarefas.json atual
//   node painel.mjs status <id> <status> [nota]    -> a-fazer | fazendo | feito | travado
//   node painel.mjs aguarda <id> <quem> <o que falta> -> marca como aguardando alguém
//   node painel.mjs nota <id> <texto>              -> troca a nota da tarefa
//   node painel.mjs log <texto>                    -> registra uma atualização no histórico
//   node painel.mjs decisao <id> <resposta>        -> marca uma decisão como resolvida
//   node painel.mjs lista                          -> mostra tudo
// A senha vem do arquivo .senha (fora do repositório) ou da variável PAINEL_SENHA.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pbkdf2Sync, randomBytes, createCipheriv } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FONTE = join(AQUI, 'tarefas.json');
const SAIDA = join(AQUI, 'dados.enc.json');
const ITER = 600000;
const STATUS = ['a-fazer', 'fazendo', 'aguardando', 'feito', 'travado'];

function senha() {
  const arq = join(AQUI, '.senha');
  const s = process.env.PAINEL_SENHA || (existsSync(arq) ? readFileSync(arq, 'utf8') : '');
  if (!s.trim()) { console.error('Sem senha: crie o arquivo .senha ou defina PAINEL_SENHA.'); process.exit(1); }
  return s.trim().toLowerCase();
}
const ler = () => JSON.parse(readFileSync(FONTE, 'utf8'));
function gravar(d, textoLog) {
  const agora = new Date().toISOString();
  d.atualizadoEm = agora;
  if (textoLog) d.registro.unshift({ quando: agora, texto: textoLog });
  d.registro = d.registro.slice(0, 40);
  writeFileSync(FONTE, JSON.stringify(d, null, 2) + '\n', 'utf8');
  const salt = randomBytes(16), iv = randomBytes(12);
  const chave = pbkdf2Sync(senha(), salt, ITER, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', chave, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(d), 'utf8'), c.final(), c.getAuthTag()]);
  writeFileSync(SAIDA, JSON.stringify({ v: 1, iter: ITER, salt: salt.toString('base64'), iv: iv.toString('base64'), ct: ct.toString('base64') }) + '\n');
  console.log('ok: dados.enc.json gerado (' + d.tarefas.length + ' tarefas)');
}
const tarefa = (d, id) => {
  const t = d.tarefas.find(x => String(x.id) === String(id));
  if (!t) { console.error('Tarefa ' + id + ' não existe.'); process.exit(1); }
  return t;
};

const [cmd, a, b, ...resto] = process.argv.slice(2);
const d = ler();
if (cmd === 'gerar') gravar(d);
else if (cmd === 'status') {
  if (!STATUS.includes(b)) { console.error('Status válidos: ' + STATUS.join(', ')); process.exit(1); }
  const t = tarefa(d, a); t.status = b;
  if (resto.length) t.nota = resto.join(' ');
  const rot = { 'a-fazer': 'voltou para não começou', fazendo: 'em andamento', aguardando: 'aguardando', feito: 'concluída', travado: 'travada' }[b];
  gravar(d, `${t.titulo}: ${rot}.` + (resto.length ? ' ' + resto.join(' ') : ''));
} else if (cmd === 'aguarda') { const t = tarefa(d, a); t.status = 'aguardando'; t.aguarda = b; t.falta = resto.join(' '); gravar(d, t.titulo + ': aguardando ' + b + '.'); }
  else if (cmd === 'nota') { const t = tarefa(d, a); t.nota = [b, ...resto].join(' '); gravar(d); }
else if (cmd === 'log') gravar(d, [a, b, ...resto].filter(Boolean).join(' '));
else if (cmd === 'decisao') {
  const x = d.decisoes.find(y => y.id === a);
  if (!x) { console.error('Decisão ' + a + ' não existe.'); process.exit(1); }
  x.resolvida = true; x.resposta = [b, ...resto].filter(Boolean).join(' ');
  gravar(d, `Decisão fechada: ${x.texto} ${x.resposta}`);
} else if (cmd === 'lista') {
  for (const t of d.tarefas) console.log(String(t.id).padStart(2), t.status.padEnd(8), t.resp.padEnd(10), t.titulo);
} else { console.log('Comandos: gerar | status | nota | log | decisao | lista'); }
