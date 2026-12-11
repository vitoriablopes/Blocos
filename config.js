/* Configuração da versão hospedada do Bloco.
   Preencha depois de seguir o LEIAME.md. Sem o ID do Google, o Bloco
   funciona só neste navegador (sem conta). */
window.BLOCO_CONFIG = {
  // ID do cliente OAuth do Google (termina em .apps.googleusercontent.com)
  googleClientId: '800916447128-3nscvpntur6g8nu2brghr02haj7c495m.apps.googleusercontent.com',
  // Endereço do seu Worker da Cloudflare (ex.: https://bloco.seu-nome.workers.dev)
  // Usado para importar pela API do Notion e para manter o login sem pedir de novo a cada hora.
  worker: 'https://bloco.biaferreira310.workers.dev'
};
