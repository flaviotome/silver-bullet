import { registerSW } from 'virtual:pwa-register';
import { say } from './toast';

/**
 * Service worker: deixa o app abrir sem internet e instalável.
 * Versão nova não entra sozinha: o usuário vê "Nova versão disponível · Atualizar" e escolhe a hora.
 * Desligado em desenvolvimento para não servir código velho do cache.
 */
export function registerPWA(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const update = registerSW({
    onNeedRefresh() {
      say('Nova versão disponível.', 'task', { label: 'Atualizar', fn: () => void update(true) }, { sticky: true });
    },
    onOfflineReady() {
      say('Pronto para usar sem internet.', 'note');
    },
    onRegisterError(err) {
      console.warn('Service worker não registrado', err);
    },
  });
}
