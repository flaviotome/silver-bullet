import './styles/index.css';
import { localClassifier } from './ai/classifier';
import { LocalStore } from './data/local-store';
import { submit } from './ui/actions';
import { $ } from './ui/dom';
import { bindDragGlobal } from './ui/drag';
import { load, loadCorrections, watchPending } from './ui/loader';
import { bindMenu } from './ui/menu';
import { bindNav } from './ui/nav';
import { render } from './ui/render';
import { applyPrefs, bindSettings, normalizePrefs, quiet } from './ui/settings';
import { shellHTML } from './ui/shell';
import { services, setRenderer, state } from './ui/state';
import { bindTip, showTip } from './ui/tip';
import { say } from './ui/toast';

const store = new LocalStore(window.localStorage);
services.store = store;
services.classifier = localClassifier;
state.prefs = normalizePrefs(store.peekPrefs());

$('#app').innerHTML = shellHTML;
quiet(applyPrefs);
setRenderer(render);

bindSettings();
bindTip();
bindMenu();
bindDragGlobal();
bindNav();
$<HTMLFormElement>('#f').addEventListener('submit', (e) => void submit(e));
$('#in').addEventListener('input', () => { if ($('#msg').classList.contains('err')) say(''); });

watchPending();
load();
void loadCorrections();
showTip();
