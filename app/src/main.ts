import './styles/app.css';
import { isoWeek, longDate, MONTHS, parseDay, today } from './domain/dates';

/**
 * Esqueleto da fase 1. A interface completa do protótipo é portada na tarefa 1.2;
 * por enquanto a página só confirma que estilos, domínio e build funcionam juntos.
 */
const sel = today();
const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  const month = MONTHS[parseDay(sel).getMonth()];
  root.innerHTML = `
    <div class="app" style="grid-template-columns:minmax(0,760px)">
      <main class="main">
        <article class="page">
          <div class="hd">
            <div class="tt">
              <div class="cap"></div>
              <h1><span class="ttl"></span><span class="badge">hoje</span></h1>
            </div>
          </div>
          <div class="ln sec t"><h2>Em construção</h2></div>
          <div class="ln"><span class="gut"></span><span class="tx">Fase 1: estrutura do projeto pronta</span></div>
          <div class="ln"><span class="gut"></span><span class="tx">Próximo: portar a interface do protótipo</span></div>
          <div class="ln"><span class="gut"></span><span class="tx"></span></div>
        </article>
      </main>
    </div>`;
  root.querySelector('.cap')!.textContent = `${month} · semana ${isoWeek(sel)}`;
  root.querySelector('.ttl')!.textContent = longDate(sel);
}
requestAnimationFrame(() => document.documentElement.classList.remove('no-anim'));
