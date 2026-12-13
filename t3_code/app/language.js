'use strict';

// English is the fallback. The fragment override stays inside the ingress iframe.
const language = ['#de', '#en'].includes(location.hash)
  ? location.hash.slice(1) : /^de(-|$)/i.test(navigator.language) ? 'de' : 'en';
window.addEventListener('hashchange', () => location.reload());

const german = new Map([
  ['CPU cores', 'CPU-Kerne'], ['Memory stop', 'Speichergrenze'], ['Metrics enabled', 'Messwerte aktiviert'],
  ['T3 stopped at the memory threshold. Free memory before restarting.', 'T3 wurde an der Speichergrenze gestoppt. Gib vor dem Neustart Arbeitsspeicher frei.'],
  ['Selected files are available as a read-only snapshot in /run/ha-selected. Restart the app to refresh it.', 'Die ausgewählten Dateien liegen als schreibgeschützte Kopie in /run/ha-selected. Starte die App zum Aktualisieren neu.'],
  ['Language', 'Sprache'],
  ['Architecture', 'Architektur'], ['Memory', 'Arbeitsspeicher'],
  ['Local server', 'Lokaler Server'], ['retries', 'Versuche'],
  ['running', 'läuft'], ['retrying', 'neuer Versuch'], ['stopped', 'gestoppt'],
  ['healthy', 'erreichbar'], ['checking', 'Prüfung läuft'], ['unresponsive', 'keine Antwort'],
  ['connected', 'verbunden'], ['connecting', 'Verbindungsaufbau'], ['offline', 'nicht verknüpft'],
  ['revoked', 'widerrufen'], ['provisioning', 'Einrichtung'], ['starting', 'Start'], ['unknown', 'unbekannt'],
  ['Starting', 'Startet'],
  ['Resources', 'Ressourcen'],
  ['App CPU', 'CPU der App'],
  ['App memory', 'Arbeitsspeicher'],
  ['Free disk', 'Freier Speicher'],
  ['Projects', 'Projekte'],
  ['T3 runtimes', 'T3-Laufzeiten'],
  ['Providers', 'Anbieter'],
  ['Caches', 'Zwischenspeicher'],
  ['App uptime', 'Laufzeit der App'],
  ['100% CPU equals one core. Storage estimates refresh every five minutes.', '100 % CPU entspricht einem Kern. Die Speicherwerte werden alle fünf Minuten neu geschätzt.'],
  ['Local T3 server', 'Lokaler T3-Server'],
  ['Checking…', 'Prüfung läuft…'],
  ['Connection history since app start', 'Verbindungsverlauf seit App-Start'],
  ['Last successful check', 'Letzte erfolgreiche Prüfung'],
  ['Last disconnect', 'Letzte Trennung'],
  ['Disconnects', 'Trennungen'],
  ['Launcher restarts', 'Launcher-Neustarts'],
  ['Restart T3', 'T3 neu starten'],
  ['Diagnostics', 'Diagnose'],
  ['Copy diagnostics', 'Diagnose kopieren'],
  ['Only approve if you requested this link and the codes match. This gives your T3 account control of the workspace.', 'Bestätige die Verknüpfung nur, wenn du sie angefordert hast und die Codes übereinstimmen. Dein T3-Konto erhält die Kontrolle über die Arbeitsumgebung.'],
  ['Open T3 Connect ↗', 'T3 Connect öffnen ↗'],
  ['Cancel sign-in', 'Anmeldung abbrechen'],
  ['Refresh status', 'Status aktualisieren'],
  ['Link T3 account', 'T3-Konto verknüpfen'],
  ['Unlink and sign out', 'Verknüpfung aufheben und abmelden'],
  ['AI providers', 'KI-Anbieter'],
  ['In T3 Code, open', 'Öffne in T3 Code'],
  ['and select your Home Assistant environment. Choose a provider to install it and sign in.', 'und wähle deine Home-Assistant-Umgebung aus. Wähle einen Anbieter, installiere ihn und melde dich an.'],
  ['Setup guide ↗', 'Anleitung ↗'],
  ['Codex setup guide', 'Anleitung für Codex'],
  ['Claude Code setup guide', 'Anleitung für Claude Code'],
  ['Google Antigravity setup guide', 'Anleitung für Google Antigravity'],
  ['Check sign-ins, update providers or add other agents in T3 Code.', 'In T3 Code kannst du Anmeldungen prüfen, Anbieter aktualisieren und weitere Agenten hinzufügen.'],
  ['First project', 'Erstes Projekt'],
  ['After linking your account, select this environment in T3 Code and set up a provider. Open', 'Wähle nach der Verknüpfung diese Umgebung in T3 Code aus und richte einen Anbieter ein. Öffne'],
  ['and clone a repository in its terminal. Add the cloned folder as a project.', 'und klone im Terminal ein Repository. Füge den geklonten Ordner als Projekt hinzu.'],
  ['Sign-in is optional for public projects. Run these commands in the remote terminal. Login status refreshes once a minute.', 'Bei öffentlichen Projekten ist die Anmeldung optional. Führe diese Befehle im Remote-Terminal aus. Der Anmeldestatus wird jede Minute aktualisiert.'],
  ['Copy', 'Kopieren'],
  ['Copy GitHub login command', 'Befehl zur GitHub-Anmeldung kopieren'],
  ['Copy Git setup command', 'Befehl zur Git-Einrichtung kopieren'],
  ['Copy SSH configuration', 'SSH-Konfiguration kopieren'],
  ['ED25519 host fingerprint', 'ED25519-Fingerabdruck des Hosts'],
  ['Desktop SSH configuration', 'SSH-Konfiguration für den Desktop'],
  ['Use your Home Assistant LAN address and the host port set in Network. Add this entry to', 'Verwende die LAN-Adresse von Home Assistant und den unter Netzwerk eingestellten Host-Port. Ergänze den Eintrag in'],
  ['if the alias is unused.', 'sofern der Alias noch frei ist.'],
  ['Host name or IP', 'Hostname oder IP'],
  ['Host port', 'Host-Port'],
  ['Run', 'Führe'],
  ['and compare the fingerprint above. In T3 Desktop, add', 'aus und vergleiche den Fingerabdruck mit dem oben angezeigten Wert. Füge in T3 Desktop'],
  ['as an SSH route to this environment.', 'als SSH-Route für diese Umgebung hinzu.'],
  ['Home Assistant files', 'Home-Assistant-Dateien'],
  ['Checking the environment…', 'Umgebung wird geprüft…'],
  ['Link this workspace to your T3 account to use it from your desktop.', 'Verknüpfe diese Umgebung mit deinem T3-Konto, um sie vom Desktop aus zu nutzen.'],
  ['Access was revoked. Link your account again to reconnect.', 'Der Zugriff wurde widerrufen. Verknüpfe dein Konto erneut.'],
  ['Registering this environment with T3 Connect…', 'Umgebung wird bei T3 Connect registriert…'],
  ['Account linked. Waiting for the T3 Connect tunnel…', 'Konto verknüpft. Warte auf den Tunnel von T3 Connect…'],
  ['Your environment is reachable through T3 Connect.', 'Deine Umgebung ist über T3 Connect erreichbar.'],
  ['Cannot read T3 status. Check the app logs and your network.', 'T3-Status nicht verfügbar. Prüfe das App-Protokoll und das Netzwerk.'],
  ['Signed in', 'Angemeldet'], ['Signed out', 'Abgemeldet'], ['Unverified', 'Unbestätigt'],
  ['Sign-in time remaining', 'Verbleibende Anmeldezeit'],
  ['Last checked', 'Zuletzt geprüft um'],
  ['Running', 'Läuft'], ['Off', 'Aus'], ['Stopped', 'Gestoppt'], ['Failed', 'Fehlgeschlagen'],
  ['User coder · Port 2222 in the app · Authorized keys', 'Benutzer coder · Port 2222 in der App · Autorisierte Schlüssel'],
  ['Add an SSH public key in the app configuration and restart to enable SSH.', 'Hinterlege einen öffentlichen SSH-Schlüssel in der App-Konfiguration und starte die App neu, um SSH zu aktivieren.'],
  ['Check SSH public keys and the app log, then restart the app.', 'Prüfe die öffentlichen SSH-Schlüssel und das App-Protokoll. Starte die App anschließend neu.'],
  ['Enter a host name or IP and a port from 1 to 65535.', 'Gib einen Hostnamen oder eine IP-Adresse und einen Port von 1 bis 65535 ein.'],
  ['Copied', 'Kopiert'], ['Text selected. Use your device’s Copy action.', 'Text markiert. Nutze die Kopierfunktion deines Geräts.'],
  ['Responding', 'Erreichbar'], ['Unresponsive', 'Keine Antwort'],
  ['Local checks failed three times. If work has stalled, restart T3.', 'Drei lokale Prüfungen sind fehlgeschlagen. Falls die Arbeit stillsteht, starte T3 neu.'],
  ['Less than 2 GiB free on shared storage. Free space before builds or installs.', 'Weniger als 2 GiB gemeinsamer Speicher frei. Schaffe vor Builds oder Installationen Platz.'],
  ['Restarting', 'Neustart'], ['Retrying', 'Neuer Versuch'], ['Working…', 'In Arbeit…'],
  ['Unlinked', 'Nicht verknüpft'], ['Connected', 'Verbunden'], ['Connecting', 'Verbindet'],
  ['Revoked', 'Widerrufen'], ['Provisioning', 'Einrichtung'], ['Unknown', 'Unbekannt'],
  ['Restarting T3…', 'T3 wird neu gestartet…'],
  ['T3 Connect status may be stale.', 'Der Status von T3 Connect ist möglicherweise veraltet.'],
  ['Approve this environment with your T3 account.', 'Bestätige diese Umgebung mit deinem T3-Konto.'],
  ['Disconnecting…', 'Verbindung wird getrennt…'],
  ['Launcher stopped. Retrying in', 'Launcher gestoppt. Neuer Versuch in'],
  ['Launcher stopped. Check storage and the app log, then restart T3.', 'Launcher gestoppt. Prüfe Speicher und App-Protokoll und starte T3 neu.'],
  ['Read-only access is on. T3, agents and SSH/SFTP users can read /ha/config, including any readable secrets.', 'Lesezugriff aktiv. T3, Agenten und SSH-/SFTP-Nutzer können /ha/config einschließlich lesbarer Zugangsdaten einsehen.'],
  ['Access is blocked. Check that Home Assistant mounted /ha/config read-only and the coder account can read it.', 'Zugriff gesperrt. Prüfe, ob Home Assistant /ha/config schreibgeschützt eingebunden hat und der Benutzer coder Leserechte hat.'],
  ['Access is off. To allow read-only access, enable “Read Home Assistant configuration files” in the app configuration and restart the app.', 'Zugriff deaktiviert. Aktiviere „Home-Assistant-Konfigurationsdateien lesen“ in der App-Konfiguration und starte die App neu.'],
  ['Active T3', 'T3 aktiv'], ['Bundled', 'Mitgeliefert'],
  ['Unavailable', 'Nicht verfügbar'],
  ['Cannot refresh the dashboard. Displayed values may be stale.', 'Das Dashboard lässt sich nicht aktualisieren. Die Werte sind möglicherweise veraltet.'],
  ['Setup unavailable. Reopen this page from Home Assistant.', 'Einrichtung nicht verfügbar. Öffne die Seite erneut über Home Assistant.'],
  ['Disconnect all T3 Connect clients and sign out? Project files and provider logins will stay here.', 'Alle T3-Connect-Clients trennen und abmelden? Projektdateien und Anbieteranmeldungen bleiben erhalten.'],
  ['Restart T3? This can interrupt jobs and disconnect clients. SSH stays running.', 'T3 neu starten? Dabei können Aufträge unterbrochen und Clients getrennt werden. SSH läuft weiter.'],
  ['Request failed. Check the current status before retrying.', 'Anfrage fehlgeschlagen. Prüfe vor dem nächsten Versuch den aktuellen Status.'],
  ['Cannot restart T3. Check storage and the app log.', 'Neustart fehlgeschlagen. Prüfe Speicher und App-Protokoll.'],
  ['Sign-in failed or expired. Check your connection and try again.', 'Anmeldung fehlgeschlagen oder abgelaufen. Prüfe die Verbindung und versuche es erneut.'],
  ['Sign-out could not be confirmed. Check your T3 Connect account and revoke access there if necessary.', 'Abmeldung nicht bestätigt. Prüfe dein T3-Connect-Konto und widerrufe dort bei Bedarf den Zugriff.'],
  ['T3 has no active link. Check the account on your desktop.', 'Keine aktive Verknüpfung. Prüfe das Konto auf dem Desktop.'],
  ['The tunnel client is stopped. Check the app log and available memory.', 'Tunnel-Client gestoppt. Prüfe App-Protokoll und freien Arbeitsspeicher.'],
  ['The tunnel client is starting. Allow a minute for it to register.', 'Tunnel-Client startet. Die Registrierung kann eine Minute dauern.'],
  ['The relay is unreachable. Check outbound network access from Home Assistant.', 'Relay nicht erreichbar. Prüfe ausgehende Verbindungen von Home Assistant.'],
  ['Cloudflare has no active tunnel yet. After a restart, allow a few minutes. If this persists, check outbound connectivity.', 'Cloudflare hat noch keinen aktiven Tunnel. Warte nach dem Neustart einige Minuten und prüfe bei Bedarf ausgehende Verbindungen.'],
  ['The tunnel cannot reach the local T3 server. Check launcher status and the app log.', 'Der Tunnel erreicht den lokalen T3-Server nicht. Prüfe Launcher-Status und App-Protokoll.'],
  ['The relay name did not resolve. Check DNS on the Home Assistant host.', 'Der Relay-Name konnte nicht aufgelöst werden. Prüfe DNS auf dem Home-Assistant-Host.'],
  ['The relay check timed out. Check internet access and retry after the next refresh.', 'Zeitüberschreitung beim Relay. Prüfe die Internetverbindung und versuche es nach der Aktualisierung erneut.'],
  ['The tunnel client is missing. Check the app image.', 'Tunnel-Client fehlt. Prüfe das App-Image.']
]);

function translate(text) {
  return language === 'de' ? german.get(text) ?? text : text;
}

document.documentElement.lang = language;
if (language === 'de') {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const label = node.data.trim();
    if (german.has(label)) node.data = node.data.replace(label, translate(label));
  }
  for (const element of document.querySelectorAll('[aria-label]')) {
    element.setAttribute('aria-label', translate(element.getAttribute('aria-label')));
  }
}
