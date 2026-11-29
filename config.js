// Supabase → Project Settings → API bölümünden al.
// "anon" / "publishable" anahtarı herkese açık olabilir; güvenliği schema.sql içindeki
// satır güvenliği (RLS) politikaları sağlar. "service_role" anahtarını ASLA buraya koyma.
export const SUPABASE_URL = 'https://PROJE-KODUN.supabase.co';
export const SUPABASE_ANON_KEY = 'ANON-VEYA-PUBLISHABLE-ANAHTARIN';

// WebRTC sunucuları. STUN çoğu bağlantı için yeter.
// Bazı ağlarda (kurumsal ağ, bazı mobil operatörler) bağlantı kurulamaz;
// o zaman TURN sunucusu ekle (örn. metered.ca, Cloudflare Calls veya kendi coturn'un).
export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  // {
  //   urls: ['turn:turn.ornek.com:3478?transport=udp', 'turns:turn.ornek.com:443?transport=tcp'],
  //   username: 'KULLANICI',
  //   credential: 'SIFRE',
  // },
];
