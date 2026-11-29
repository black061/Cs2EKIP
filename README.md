# Yankı · sesli sohbet

Odalı sesli sohbet, her odada yazılı sohbet, hesapla giriş. Sunucu yazmana gerek yok: statik dosyalar + Supabase. GitHub Pages'te yayınlanır.

- **Giriş:** e-posta + şifre (Supabase Auth). Giriş yapmayan oda listesini, mesajları ve ses kanallarını göremez.
- **Odalar:** istediğin kadar oda açılır. Bir odadan çıkınca bağlantılar tamamen kapanır; farklı odalardaki kişiler birbirini duymaz.
- **Yazılı sohbet:** her odanın kendi mesaj geçmişi var (son 80 mesaj açılışta yüklenir).
- **Ses kalitesi:** Opus 48 kHz, 128 kbps mono (konuşma) ya da 256 kbps stereo (stüdyo/müzik), FEC açık. Yankı/gürültü bastırma ayarlanabilir.
- **Ekstralar:** kişi başı ses seviyesi, sağır/sessiz, davet bağlantısı, konuşurken avatar çevresinde canlı ekolayzır.

## Kurulum

### 1) Supabase projesi
1. [supabase.com](https://supabase.com) → **New project**.
2. **SQL Editor → New query**: `schema.sql` dosyasının tamamını yapıştırıp **Run**'a bas. Tablolar, güvenlik politikaları ve Realtime ayarları kurulur.
3. **Authentication → Sign In / Providers → Email**: hesap açılır açılmaz girilsin istiyorsan **Confirm email**'i kapat. Açık bırakırsan kayıttan sonra e-postadaki bağlantı gerekir.
4. **Authentication → URL Configuration**: *Site URL* alanına yayınlayacağın adresi yaz (örn. `https://kullanici.github.io/yanki/`).
5. **Project Settings → API**: *Project URL* ve *anon / publishable* anahtarını kopyala.

### 2) Ayar dosyası
`config.js` içine adresi ve anahtarı yaz. Anon/publishable anahtarı GitHub'da herkese açık olabilir; güvenliği `schema.sql` içindeki politikalar sağlar. **`service_role` anahtarını asla koyma.**

### 3) GitHub'a yükle ve yayınla
1. Yeni bir repo aç, bu klasördeki dosyaları yükle (`index.html`, `style.css`, `app.js`, `config.js`, `schema.sql`, `README.md`).
2. **Settings → Pages → Build and deployment**: *Deploy from a branch* → `main` / `(root)` → Save.
3. Birkaç dakika sonra `https://KULLANICI.github.io/REPO/` adresinde yayında. Mikrofon için HTTPS gerekir, Pages zaten HTTPS verir.

Yerelde denemek için: `python3 -m http.server 8000` → `http://localhost:8000` (localhost'ta mikrofon izni çalışır).

## Sadece arkadaşların girsin istiyorsan
Varsayılan olarak herkes hesap açabilir. Kapatmak için:
1. Supabase → **Authentication → Sign In / Providers**: **Allow new users to sign up** kapat.
2. Arkadaşlarını **Authentication → Users → Add user** ile kendin ekle (e-posta + şifre, kullanıcı adı için *User metadata*'ya `{"username": "Ayşe"}` yaz).
3. İstersen `index.html` içindeki "Kayıt ol" sekmesini sil.

## Bilmen gerekenler
- **Kişi sınırı:** ses, kişiler arası doğrudan bağlantıyla (mesh) çalışır. Herkes herkese ses gönderir; 4–6 kişiye kadar çok iyi, 8 kişi üst sınır. Daha kalabalık odalar için SFU gerekir (LiveKit gibi).
- **TURN:** bazı ağlarda (kurumsal ağ, bazı mobil operatörler) doğrudan bağlantı kurulamaz, kullanıcı "bağlanıyor…" durumunda kalır. `config.js` içine bir TURN sunucusu ekle (metered.ca, Cloudflare Calls veya kendi coturn'un).
- **Kulaklık:** hoparlörle konuşanlarda yankı olur. Stüdyo modunda yankı engelleme kapalı olduğundan kulaklık şart.
- **Supabase ücretsiz plan:** eşzamanlı Realtime bağlantı ve mesaj sınırı vardır; arkadaş grubu için fazlasıyla yeter. Ses verisi Supabase'den geçmez, yalnızca bağlantı kurma mesajları geçer.
- **Odayı silme:** odayı açan kişi, oda boşken kenar çubuğunda üzerine gelince çıkan çöp kutusuyla silebilir (mesajları da gider).
