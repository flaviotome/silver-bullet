import { ICONS, svgMark } from './icons';

/** Estrutura fixa da tela (sem dados do usuário; os dados entram depois por textContent). */
export const shellHTML = `
<div class="app">
  <aside class="side" aria-label="Navegação do caderno">
    <div class="brand"><div><b>Bullet Journal</b><span class="cap" id="brandSub">Seu caderno</span></div>
      <button class="sideX" id="sideClose" aria-label="Recolher painel lateral" title="Recolher painel  [">${ICONS.panelClose}</button></div>
    <section class="card" aria-label="Mini calendário">
      <div class="calh"><h3 id="calTitle">Mês</h3>
        <button class="mini" id="calPrev" aria-label="Mês anterior">${ICONS.prevSm}</button>
        <button class="mini" id="calNext" aria-label="Próximo mês">${ICONS.nextSm}</button>
      </div>
      <div class="grid" id="cal"></div>
    </section>
    <section class="card" id="sumCard" aria-label="Resumo da semana">
      <h3>Esta semana</h3>
      <div class="sum"><span class="t">${svgMark('dot', 12)}</span><span>Tarefas abertas</span><span id="sT">0</span></div>
      <div class="sum"><span class="e">${svgMark('ring', 12)}</span><span>Eventos</span><span id="sE">0</span></div>
      <div class="sum"><span class="n">${svgMark('dash', 12)}</span><span>Notas</span><span id="sN">0</span></div>
      <div class="bar"><i id="sBar" style="width:0"></i></div>
      <span class="cap" id="sDone">Nenhuma tarefa ainda</span>
    </section>
    <span class="pill" id="pill"><i></i><span>Salvo neste aparelho</span></span>
  </aside>

  <main class="main">
    <div class="top">
      <button class="ib" id="sideOpen" aria-label="Mostrar painel lateral" title="Mostrar painel  [">${ICONS.panelOpen}</button>
      <button class="ib" id="prev" aria-label="Anterior">${ICONS.prev}</button>
      <button class="tb" id="hoje">Hoje</button>
      <button class="ib" id="next" aria-label="Próximo">${ICONS.next}</button>
      <span class="sp"></span>
      <div class="seg" role="group" aria-label="Visão"><button id="vDia" aria-pressed="true">Dia</button><button id="vMes" aria-pressed="false">Mês</button></div>
      <button class="ib" id="gear" aria-label="Configurações" aria-haspopup="dialog">${ICONS.gear}</button>
    </div>
    <div class="tip" id="tip" role="note" hidden>${ICONS.grip}<span id="tipT"></span><button class="tb" id="tipX">Entendi</button></div>
    <article class="page" id="page" aria-live="polite"></article>
    <div class="legend cap"><span class="t">• tarefa</span><span class="e">○ evento</span><span class="n">– nota</span><span>× feita · › migrada · * prioridade</span></div>
    <div class="comp">
      <form id="f" autocomplete="off">
        <label class="field"><input id="in" type="text" placeholder="Anote algo: pagar conta de luz amanhã" aria-label="Entrada rápida" enterkeyhint="send"><span class="cap">Enter ↵</span></label>
        <button class="send" id="go" type="submit" aria-label="Anotar">${ICONS.send}</button>
      </form>
      <div class="fb cap" id="msg" role="status"></div>
    </div>
  </main>
</div>
<div class="ov" id="ov" hidden>
  <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT">
    <div class="dlgh"><h2 id="dlgT">Configurações</h2><button class="ib" id="dlgX" aria-label="Fechar">${ICONS.close}</button></div>
    <section id="acct" aria-labelledby="acctT" hidden>
      <h3 id="acctT">Conta</h3>
      <div class="acct" id="acctBody"></div>
    </section>
    <section>
      <h3>Layout</h3>
      <div class="skins" role="group" aria-label="Layout">
        <button class="sk" data-pick="journal" aria-pressed="false"><div class="pv" data-skin="journal"><div><p>Quinta, 3</p><span class="t">Pagar conta</span><span class="e">Dentista</span><span class="n">Ideia nova</span></div></div><b>Journal</b><small>Página pautada, escrita à mão e três canetas.</small></button>
        <button class="sk" data-pick="minimal" aria-pressed="false"><div class="pv" data-skin="minimal"><div><p>Quinta, 3</p><span class="t">Pagar conta</span><span class="e">Dentista</span><span class="n">Ideia nova</span></div></div><b>Minimalista</b><small>Tons pastéis, sem pautas e só o essencial na tela.</small></button>
        <button class="sk" data-pick="neon" aria-pressed="false"><div class="pv" data-skin="neon"><div><p>QUINTA, 3</p><span class="t">Pagar conta</span><span class="e">Dentista</span><span class="n">Ideia nova</span></div></div><b>Moderno</b><small>Grade luminosa e cores néon, à la anos 80.</small></button>
      </div>
    </section>
    <section>
      <h3>Aparência</h3>
      <div class="sw"><div><b id="tgL">Modo escuro</b><span class="cap">Vale para todos os layouts.</span></div><button class="tg" id="tg" role="switch" aria-checked="false" aria-labelledby="tgL"></button></div>
    </section>
    <section>
      <h3>Dados</h3>
      <div class="data-acts">
        <button class="tb" id="bkExport">${ICONS.download}<span>Baixar backup</span></button>
        <button class="tb" id="bkImportBtn">${ICONS.upload}<span>Importar backup</span></button>
        <input type="file" id="bkImport" accept="application/json,.json" hidden>
      </div>
      <p class="cap bk-note" id="bkNote" role="status">Um arquivo JSON com todas as entradas e correções. Importar não apaga nada: só acrescenta o que falta.</p>
    </section>
    <span class="cap" id="setNote">Suas escolhas ficam salvas neste aparelho.</span>
  </div>
</div>`;
