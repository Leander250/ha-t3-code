# T3 Code für Home Assistant

[English guide](DOCS.md)

Die App stellt eine eigene Linux-Umgebung auf deinem Home-Assistant-Rechner bereit. Projekte und Zugangsdaten auf dem Desktop bleiben dort, bis du sie selbst überträgst. Unterstützt werden Home Assistant OS auf amd64 und aarch64.

## Installieren und verbinden

1. Öffne in Home Assistant **Einstellungen → Apps → App installieren → ⋮ → Repositories**. Füge `https://github.com/Leander250/ha-t3-code` hinzu und installiere **T3 Code**.
2. Lass den Schutzmodus aktiviert. Aktiviere bei Bedarf den automatischen Start. Starte die App und öffne als Administrator die Weboberfläche. Unten kannst du zwischen **Deutsch** und **English** wechseln.
3. Wähle **T3-Konto verknüpfen** und öffne T3 Connect. Prüfe, ob die Codes übereinstimmen. Bestätige nur eine selbst angeforderte Verknüpfung. Das Konto erhält Zugriff auf die gesamte Arbeitsumgebung.
4. Die App wartet höchstens 15 Minuten auf die Anmeldung. **Anmeldung abbrechen** beendet die lokale Anfrage. Falls du die Verknüpfung bereits bestätigt hast, wähle **Status aktualisieren** und bei Bedarf **Verknüpfung aufheben und abmelden**.
5. Melde dich auf dem Desktop mit demselben Konto an. Wähle unter **Settings → Environments** die neue Umgebung aus. Gib ihr einen eindeutigen Namen und prüfe unter **Sharing & access** die Gerätefreigabe.

## Direkter Zugriff über LAN oder Tailscale

Standardmäßig ist T3 nur innerhalb der App erreichbar, entfernte Clients nutzen T3 Connect. Mit **LAN-Zugriff** verbinden sie sich stattdessen mit deinem Home-Assistant-Host. Die Option ist zunächst aus.

1. Aktiviere in der **Konfiguration** der App **LAN-Zugriff**. Lege unter **Netzwerk** einen Host-Port für `3773/tcp` fest, zum Beispiel `3773`. Speichere und starte die App neu, wenn keine Aufträge laufen.
2. Führe `t3 pair --base-dir /data/home/.t3` in einem Terminal dieser Umgebung aus, über deine bestehende Verbindung oder SSH. Der Kopplungslink funktioniert einmal und läuft nach fünf Minuten ab.
3. Der angezeigte Link enthält die interne Adresse der App. Ersetze Host und Port durch die Adresse von Home Assistant und den Host-Port, zum Beispiel `http://homeassistant.local:3773/pair#token=…`. Öffne ihn im Browser oder füge ihn beim Hinzufügen einer Umgebung in der Desktop- oder Mobil-App von T3 Code ein. `app.t3.codes` kann diese unverschlüsselte HTTP-Adresse nicht nutzen.
4. Prüfe, ob die direkte Verbindung funktioniert, bevor du die Verknüpfung mit T3 Connect aufhebst.

Für den Zugriff von unterwegs muss Tailscale auf dem Home-Assistant-Host und deinem Computer laufen und verbunden sein. Verwende dann im Link den Tailscale-Namen oder die Tailscale-Adresse des Hosts. Eine Portweiterleitung im Router ist nicht nötig. Leite diesen Port nicht ins Internet weiter.

Die Verbindung nutzt unverschlüsseltes HTTP. Tailscale verschlüsselt sie unterwegs, dein Heimnetz nicht. Aktiviere die Option nur in einem vertrauenswürdigen Netzwerk und halte Kopplungslinks geheim. Solange sie aktiv ist, erreichen auch andere Apps auf dem Home-Assistant-Host die Anmeldeseite von T3. Ein gekoppelter Client hat die volle Kontrolle über diese Umgebung. Widerrufe Clients in T3 Code unter **Settings → Sharing & access**. Nach dem Deaktivieren und einem Neustart sind keine direkten Verbindungen mehr möglich, gekoppelte Sitzungen bleiben aber bestehen.

## Anbieter und erstes Projekt

Öffne **Settings → Providers** in T3 Code und wähle zuerst die Home-Assistant-Umgebung. Installiere dort den gewünschten Anbieter und melde dich an. Die App enthält keine vorinstallierten Agenten. T3 Code verwaltet Installation und Updates.

- Bei [Codex](https://t3.codes/docs/providers-codex) musst du für die Anmeldung per Gerätecode eventuell die entsprechende Option in den Sicherheitseinstellungen von ChatGPT aktivieren.
- Bei [Claude Code](https://t3.codes/docs/providers-claude) öffnest du die Anmeldeseite von Anthropic und gibst einen eventuell angezeigten Code in T3 ein.
- [Google Antigravity](https://t3.codes/docs/providers-antigravity) benötigt eine eigene Anmeldung in T3. Halte mindestens 1,25 GiB für die Installation frei.

Öffne `/data/home/projects` als Projekt in der neuen Umgebung. Für private GitHub-Repositories kannst du dich im Terminal dieser Umgebung anmelden.

```sh
gh auth login --web --git-protocol https
gh auth setup-git
```

Klone dein Repository und füge anschließend den geklonten Ordner als Projekt hinzu. Ersetze `OWNER/REPOSITORY` durch den Namen deines Repositorys.

```sh
cd /data/home/projects
gh repo clone OWNER/REPOSITORY
```

Starte einen kurzen Testauftrag. Prüfe vor unbeaufsichtigten Aufträgen die Berechtigungen und die [Hinweise zur Codex-Sandbox](DOCS.md#before-leaving-a-job-unattended). Aufträge, die eine Bestätigung benötigen, warten auf deine Eingabe.

## Dashboard und Wiederherstellung

- Vor **T3 neu starten** zählt die App die offenen Threads in der lokalen T3-Datenbank mit reinem Lesezugriff. Dazu gehören auch Aufträge in der Warteschlange und Threads, die auf Eingaben warten. Die Zahl ist eine Momentaufnahme. Bei fehlgeschlagener Prüfung erscheint eine Warnung. Ein App-Neustart oder ein Stopp an der Speichergrenze erfolgt ohne diese Abfrage.
- **Letzte Ereignisse seit App-Start** zeigt bis zu 20 Ereignisse mit Zeitstempel an, darunter Verbindungsprobleme, Launcher-Fehler, Reparaturen und Speicherstopps. Ein Neustart von T3 erhält die Liste. Ein Neustart der App leert sie.
- **Ressourcen** zeigt CPU, Arbeitsspeicher, freien Speicher und die Laufzeit der App. Die Speicherwerte für Projekte, T3-Laufzeiten, Anbieter und Zwischenspeicher sind Schätzungen. Eigene Installationspfade und zusätzliche Dateien sind möglicherweise nicht erfasst. Der anonyme Speicher wird separat und bei gesetzter Grenze auch als Prozentwert angezeigt. Die Größen der Verzeichnisse werden nur bei geöffnetem Dashboard ermittelt. Unter 2 GiB freiem Speicher erscheint eine Warnung.
- **Verbindungsverlauf seit App-Start** zeigt die letzte erfolgreiche Prüfung, Verbindungsabbrüche einschließlich Abmeldungen und Launcher-Neustarts. Ein Neustart der App setzt diese Werte zurück.
- **Lokaler T3-Server** prüft die Erreichbarkeit unabhängig von T3 Connect. Nach drei fehlgeschlagenen Prüfungen erscheint **Keine Antwort**. **T3 neu starten** kann laufende Aufträge unterbrechen. SSH und die Weboberfläche bleiben erreichbar.
- **Diagnose kopieren** kopiert Versionen, Architektur, Status und Ressourcenwerte ohne Anmeldecodes oder SSH-Schlüssel.

## Ressourcen und Meldungen

**CPU-Kerne für T3** begrenzt die CPU-Zuordnung des Launchers und seiner Kindprozesse. Programme können die Zuordnung ändern. **T3 an der Speichergrenze stoppen** hält T3 nach drei erhöhten Messwerten im Abstand von fünf Sekunden an. Der Grenzwert gilt ab 512 MiB und bezieht sich auf anonymen Speicher der App ohne Dateicache. Kurze Spitzen sind möglich. Aufträge können abbrechen. Gib Speicher frei und wähle anschließend **T3 neu starten**. Null deaktiviert die jeweilige Funktion. Starte die App nach Änderungen neu.

Bei einem bestehenden Paket kannst du die Sensoren für offene Threads und anonymen Speicher ergänzen. Behalte Hostnamen und Schlüssel bei, prüfe die Konfiguration und starte Home Assistant neu. Die Schnittstelle liefert nur die Anzahl der Threads. Bei fehlgeschlagener Abfrage bleibt der Wert unbekannt.

Für Sensoren und dauerhafte Meldungen kannst du das [optionale Paket](../examples/t3_code.yaml) einrichten. Erzeuge mit `openssl rand -hex 32` einen eigenen Schlüssel und hinterlege ihn in der App sowie als `t3_metrics_key` in der Datei `secrets.yaml` von Home Assistant. Starte die App neu. Passe den Hostnamen im Paket an (für die Test-App `local-t3-code-test`), prüfe die Konfiguration und starte Home Assistant nach Einbindung des Pakets neu. Port 8099 muss intern bleiben. [Ausführliche Anleitung](DOCS.md#optional-home-assistant-monitoring)

## Git im Home-Assistant-Projekt

Aktiviere mit `write-full` die Option **Git für das Home-Assistant-Projekt** und starte die App neu. Melde dich vorher als T3-Benutzer an, für GitHub bei Bedarf mit `gh auth login` und `gh auth setup-git`. Öffne `/ha/config`. Die App erkennt Branch und HTTPS-Adresse von `origin`, entfernt eingebettete Zugangsdaten und lädt den Verlauf separat. Alle versionierten Dateien müssen in der Kopie vorhanden sein. Beim Neustart ruft die App den aktuellen Stand mit `git fetch` ab. Git-Daten und IntelliJ-Einstellungen bleiben unter `/data/home/.ha-git` für alle Benutzer lesbar, auch nach dem Deaktivieren.

Prüfe vor Änderungen `git status` und `git fetch`. Führe erst `ha-config refresh`, dann nach jeder Änderung `ha-config apply DATEI` aus. Ein lokaler Hook prüft beim Commit die Inhalte gegen den Live-Stand. Verwende für bereits versionierte Dateien auch in Unterordnern `git add -- DATEI`. Neue Dateien werden standardmäßig ignoriert. Prüfe jede neue Datei vor `git add -f -- DATEI`. Ein Push aktualisiert den Branch im ursprünglichen Repository nicht. Stimme automatische Backups vorher ab. [Details](DOCS.md#native-git-in-the-home-assistant-project)

## Optionaler Zugriff

**Dateizugriff auf Home Assistant** ist bei Neuinstallationen aus. Beim Update übernimmt `automatic` bisherige Leseoptionen. Der vollständige Lesezugriff zeigt eine gefilterte Kopie, die sich bei Bedarf aktualisieren lässt. Supervisor bindet den Live-Ordner immer beschreibbar ein. Nur root kann ihn direkt öffnen. Im Lesemodus erlaubt der Dateidienst nur die Aktualisierung der Kopie. Lass den Schutzmodus aktiviert.

Sichere die HA-Konfiguration vor der Schreibfreigabe. Unter **Einstellungen → Apps → T3 Code → Konfiguration** stehen folgende Optionen zur Verfügung.

- `disabled` sperrt den Zugriff auch bei eingetragenen Ordnern.
- `read-only` zeigt eine Kopie unter `/ha/config` oder bei einer Auswahl unter `/run/ha-selected`.
- `write-selected` erfordert mindestens eine vorhandene Datei oder einen Ordner direkt unter /config. Öffne `/run/ha-selected` als Projekt.
- `write-all` ignoriert die neue Auswahl und erlaubt Änderungen unter `/ha/config`, auch an Zugangsdaten. Die Auswahl bleibt für einen späteren Moduswechsel gespeichert.
- `write-full` ignoriert die Auswahl ebenfalls. Alle Agenten und SSH-Nutzer können Zugangsdaten lesen und ausführbare Skripte ändern. Dieser Modus kopiert auch versteckte Dateien und die originale `AGENTS.md`. Die zusätzlichen Anweisungen stehen in `/ha/AGENTS.md`. Dateien über 4 MiB (außer Protokollen), Datenbanken mit Begleitdateien, Verknüpfungen, Spezialdateien, `.git`, `.storage`, `.cloud`, `.ssh`, Python-Cacheordner sowie Versions- und Sperrdateien von HA bleiben ausgeschlossen.

Mit `write-full` zeigt `ha-config refresh` die letzten 16 MiB pro Protokolldatei einschließlich `.log.1`, `.log.old` und `OZW_Log.txt`. Der Dienst lehnt Schreibzugriffe auf Protokolle ab. Prüfe den Zeitstempel. Unter Home Assistant OS findest du aktuelle Core-Meldungen unter **Einstellungen → System → Protokolle**, Zustandsänderungen im **Verlauf**.

Klappe **Dateien und Ordner** auf. Unter **Konfigurationsdateien** kannst du `configuration.yaml`, `automations.yaml`, `scripts.yaml`, `scenes.yaml`, `groups.yaml` und `customize.yaml` einzeln auswählen. Für die ersten drei Dateien kannst du beide Ordnerlisten leer lassen. Nur die ausgewählten Dateien auf dieser Ebene lassen sich ersetzen. `secrets.yaml` und `.storage` bleiben bei begrenztem Zugriff ausgeschlossen.

Unter **Häufige Konfigurationsordner** stehen `blueprints`, `custom_templates`, `packages`, `themes`, `dashboards`, `custom_components`, `esphome` und `www` zur Auswahl. Andere Namen kannst du unter **Weitere Konfigurationsordner** eintragen. Wähle nur vorhandene Dateien und Ordner. Ein fehlender Eintrag sperrt den Zugriff.

**Beim Update** bleiben bisherige Ordnerlisten zusätzlich aktiv. Übertrage ihre Einträge vor dem Wechsel zu `write-all` oder `write-full` in **Dateien und Ordner** und leere die bisherigen Listen. So erhalten zuvor gesperrte Einstellungen beim Update keinen erweiterten Zugriff.

Speichere die Einstellungen, starte die App neu und prüfe den Zugriff im Dashboard. Alle Agenten und SSH-Nutzer teilen die Rechte. Auch ausgewählte Dateien können Zugangsdaten enthalten. Außer bei `write-full` enthält die Kopie lesbare YAML-, JSON-, Jinja- und Markdown-Dateien. Versteckte Pfade, Verknüpfungen und die reservierte `AGENTS.md` bleiben ausgeschlossen. Bei einer Auswahl werden auch typische Namen mit Zugangsdaten ausgelassen. Grenzen der Kopie sind 4 MiB pro Datei (16 MiB für schreibgeschützte Protokolle), insgesamt 512 MiB und 50.000 Einträge. Die App hält die kopierten Dateien beim Erstellen und Aktualisieren im Arbeitsspeicher. Halte dafür entsprechend viel Speicher frei.

Öffne `/ha/config`, `/run/ha-selected` oder einen ausgewählten Ordner als Projekt. Außer bei `write-full` legt die App dort jeweils eine `AGENTS.md` an. Codex liest diese Projektanweisungen beim Start einer neuen Sitzung. Eine Skill-Installation ist nicht erforderlich. Andere Anbieter oder Sitzungen in einem anderen Projekt benötigen eventuell einen ausdrücklichen Hinweis.

Vor der Planung führt der Agent selbst `ha-config refresh` aus und liest die aktuellen Dateien nach der Bestätigung **Refreshed**. Das funktioniert auch im Lesemodus. Die Aktualisierung berücksichtigt neue und entfernte Dateien, schreibt nie in Home Assistant und stoppt bei offenen Änderungen. Geänderte Zugriffsrechte erfordern weiterhin einen App-Neustart.

Im Schreibmodus prüft der Agent jede Änderung, führt selbst `ha-config apply DATEI` aus und wartet auf **Applied and verified**. Möglich sind neue und geänderte Dateien in vorhandenen Ordnern. Die App prüft auf Konflikte und erhält Eigentümer und Berechtigungen. Sie übernimmt das Samba-Attribut `user.DOSATTRIB` aus der Originaldatei und prüft es vor dem Ersetzen. Bei anderen erweiterten Attributen oder besonderen Berechtigungsbits lehnt sie die Änderung ab. Home Assistant wird weder neu geladen noch neu gestartet. Bei Konflikten den Entwurf separat sichern und mit dem aktuellen Stand abgleichen. **Ein App-Neustart verwirft nicht übernommene Änderungen.** Zum Entziehen `disabled` wählen und die App neu starten. Frühere Kopien können erhalten bleiben.

**SSH und SFTP** sind zunächst deaktiviert. Hinterlege in der App-Konfiguration ausschließlich öffentliche OpenSSH-Schlüssel, einen pro Eintrag. Starte die App neu. Verwende den Benutzer `coder` und den eingestellten Netzwerkport (Standard 2222). Vergleiche beim ersten Verbindungsaufbau den Fingerabdruck mit dem Dashboard. Remote-Editoren können Projekte unter `/data/home/projects` öffnen. [Anleitung für Windows](DOCS.md#open-a-remote-project-from-windows)

Home-Assistant-Sicherungen lassen folgende Downloads und Caches aus:

- Die npm- und pip-Paketcaches und den npm-Paketcache von T3.
- Von JetBrains Toolbox installierte IDEs unter `~/.local/share/JetBrains/Toolbox/apps`, auch dort selbst abgelegte Dateien.
- Die standardmäßig von JetBrains Gateway heruntergeladenen IDE-Backends und Toolbox-Downloadarchive.
- Die Toolbox-Kommandozeilenwerkzeuge, das Programm `jetbrainsd`, heruntergeladene IDE-Agenten und IntelliJ-IDEA-Indizes.

Installiere nach einer Wiederherstellung deine IDE über JetBrains Toolbox oder Gateway neu. Dafür ist Internetzugang nötig. Die erste Verbindung kann länger dauern, weil Dateien geladen und Indizes neu erstellt werden. Projekte, Konversationsverlauf, installierte Anbieter samt Anmeldedaten, IDE-Einstellungen, selbst installierte Plugins und die lokale Änderungshistorie von IntelliJ IDEA werden gesichert.

Der erste Start nach einer Wiederherstellung kann länger dauern. Falls Supervisor den Arbeitsbereich als root kopiert hat, korrigiert die App vor dem Start von SSH und T3 die Eigentümer unter `/data/home`. Meldet eine ältere Version nach dem Wiederherstellen „Cannot prepare T3“, aktualisiere die wiederhergestellte App auf eine Version mit dieser Korrektur und starte sie erneut.

Stelle App-Daten auf derselben Prozessorarchitektur wieder her. Beim Wechsel von amd64 zu ARM64 kann die gespeicherte T3-Datei nicht ausführbar sein. Installiere die App auf dem neuen System frisch, übertrage deine Projekte separat und installiere die Anbieter über T3 Code neu. Bewahre die ursprüngliche Sicherung für Verlauf und Zugangsdaten auf.

Beende vor einem Update laufende Aufträge und sichere die App. Bei einem Wechsel von Version 0.4.0 oder älter beachte die [Hinweise zur Codex-Installation](DOCS.md#upgrading-from-040-or-earlier).
