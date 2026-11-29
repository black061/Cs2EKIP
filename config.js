export const SUPABASE_URL = 'https://agrijmtkmopsnxvacasp.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_UBgLudEkK9HCKwNWoTMQoQ_Ef2er1lm';

// STUN + herkese açık deneme TURN'ü (Open Relay). Farklı ağlardaki kişilerin sesi için gerekir.
// Kalıcı kullanım için kendi TURN hesabını açıp aşağıdaki bilgileri onunla değiştir.
export const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];
