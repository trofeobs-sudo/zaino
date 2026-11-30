# Zaino

App Android personale per compiti, voti e medie da ClasseViva (API non ufficiali, solo per uso personale).

## Struttura
- `www/index.html`: l'app (HTML/CSS/JS in un file solo)
- `www/runners/background.js`: controllo ogni ~15 minuti ad app chiusa, con notifiche
- `capacitor.config.json`: configurazione Capacitor
- `scripts/prepare-android.js`: sistema il progetto Android prima di compilare
- `keystore/debug.keystore`: chiave fissa, serve perché ogni aggiornamento si installi sopra il precedente
- `.github/workflows/build.yml`: GitHub compila l'APK a ogni modifica

## Come aggiornare l'app
1. Modifica `www/index.html` su GitHub e salva (commit su `main`).
2. Aspetta 5-8 minuti: nella scheda **Actions** la build diventa verde.
3. Dal telefono apri `https://github.com/TUO-NOME/zaino/releases/latest` e scarica **Zaino.apk**.
4. Installalo. La nuova versione si installa sopra la vecchia e i compiti spuntati restano.

## Prima installazione sul Samsung
- Consenti l'installazione da "origini sconosciute" per il browser con cui scarichi l'APK.
- All'apertura accetta il permesso per le notifiche.
- Impostazioni › App › Zaino › Batteria › **Senza restrizioni**, altrimenti One UI blocca il controllo in background.
