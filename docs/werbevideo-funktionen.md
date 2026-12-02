# Shrymp Logistics — Funktionen für das Werbevideo

Lager- und Versandsoftware für Shopify-Händler. Eine App, zwei Blickwinkel: **Admin** steuert Bestand, Aufträge und Regeln. **Lager** kommissioniert, prüft per Scan und versendet.

Ziel des Videos: zeigen, dass eine Bestellung vom Shopify-Eingang bis zum DHL-Etikett durchläuft — mit Bestand, Charge, Lagerplatz und Versand in einem System.

---

## Empfohlene Dramaturgie

1. Bestellung kommt aus Shopify an.
2. Die App entscheidet selbst: versandbereit oder warten.
3. Express geht vor, der Rest chronologisch.
4. Lager pickt am Platz, scannt zur Kontrolle, packt.
5. Lieferschein mit Charge und MHD, DHL-Etikett, Shopify wird informiert.
6. Schnitt zurück ins Büro: Bestand, Forecast, Regeln, Kennzahlen.

---

## 1. Anbindung an Shopify

**Was es tut.** Produkte, Varianten, Bestellungen, Standorte und Bestände kommen aus dem Shop. Neue und geänderte Bestellungen laufen per Webhook nach. Beim ersten Start holt ein Import die offenen Aufträge nach; die Kundenhistorie kann inklusive bereits versendeter Bestellungen nachgeladen werden.

**Was zurückgeschrieben wird** (einzeln schaltbar):

- Status-Tags an der Bestellung: versandbereit, wartet auf Bestand, gepackt.
- Fulfillment inklusive Sendungsnummer, optional mit Versandmail an den Kunden.
- Bestand nach Wareneingang, Korrektur und Packen.
- Produktdaten aus dem Editor.

**Bestandsführung.** Entweder führt die Lager-App die Menge und schreibt nach Shopify, oder Shopify bleibt führend und die App übernimmt Änderungen von dort.

**Im Bild.** Einstellungen → Shopify: Verbindung, Webhooks, Schalter für Tags, Fulfillment, Bestand, Produktdaten. Daneben eine neue Bestellung, die in der Order-Liste auftaucht.

**Satz.** „Shopify bleibt der Shop. Shrymp übernimmt das Lager.“

---

## 2. Mandanten, Rollen, Sprachen

- Mehrere Shops in einem Login. Oben im Menü wird der Mandant gewechselt.
- Zwei Rollen: **Admin** (Backoffice) und **Lager** (Halle). Admins können in die Lageransicht wechseln.
- Super-Admin kann aktive Kunden-Shops öffnen.
- Oberfläche auf Deutsch, Englisch, Polnisch, Russisch und Türkisch — pro Konto, sofort wirksam.
- Benutzer anlegen, Rolle wechseln, Passwort setzen, deaktivieren. Der letzte Admin bleibt geschützt.

**Im Bild.** Shop-Umschalter, dann derselbe Auftrag in der Lager-Ansicht. Kurz die Sprachumschaltung.

**Satz.** „Ein Login für Büro und Halle. Jeder Shop für sich.“

---

## 3. Übersicht

Kennzahlen auf einen Blick:

- Offene Aufträge, davon blockiert.
- Umsatz heute und 30 Tage, durchschnittlicher Bestellwert.
- Heute verpackte Pakete und Durchlaufzeit vom Pick bis zum Pack.
- Auftragsstatus: neu, versandbereit, in Bearbeitung, blockiert.
- Verlauf: verpackte Pakete und Umsatz pro Tag.
- Lagerwert, Stück, reserviert, nicht verfügbar, niedriger Bestand.
- Chargen: aktiv, bald ablaufend, abgelaufen.

**Satz.** „Morgens siehst du, was offen ist, was blockiert und was schon raus ist.“

---

## 4. Aufträge: SHIP oder STOP

Jede Bestellung bekommt einen Lagerstatus.

| Status | Bedeutung |
| --- | --- |
| Neu | Gerade angekommen, noch nicht entschieden |
| SHIP | Bestand reicht, Auftrag darf gepickt werden |
| STOP | Bestand reicht nicht, oder Zahlung/Fulfillment passen nicht |
| Picking | Wird gerade kommissioniert |
| Packed | Verpackt und versendet |
| Storniert | In Shopify storniert, Reservierung zurückgebucht |

**Regeln der Entscheidung.**

- Ganz oder gar nicht. Eine Bestellung wird nur versandbereit, wenn jede Position gedeckt ist.
- Express-Tags (einstellbar, Standard z. B. Express-DHL) werden zuerst bedient, unabhängig vom Datum.
- Danach die älteste Bestellung zuerst.
- SHIP nur, wenn die gewählten Zahlungs- und Fulfillment-Stati passen. Fehlt Bestand, bleibt STOP.
- Mengen werden auf Variantenebene reserviert. Chargen werden erst beim Druck des Lieferscheins fest zugewiesen.
- Bereits im Picken oder gepackte Aufträge werden nicht neu entschieden.
- Bundles werden auf ihre Komponenten aufgelöst. Sonderartikel ohne Bestand bleiben sichtbar.

**Im Bild.** Order-Liste mit Filtern (neu, SHIP, STOP, Express, unbezahlt). Eine Zeile aufklappen: Bild, SKU, bestellt, auf Lager, reserviert, verfügbar. Daneben eine STOP-Zeile mit Grund.

**Satz.** „Die App sagt nicht ungefähr, was raus kann. Entweder der Auftrag ist komplett da — oder er wartet.“

---

## 5. Picking

**Queue.** Express zuerst, danach nach Bestelldatum. Sichtbar: Positionen, Stadt, Tags, Zahlung, Fulfillment, Lagerstatus.

**Einzelauftrag.**

- Pickliste nach Lagerplatz, SKU, Menge, Charge (FEFO: ältestes MHD zuerst).
- Picking starten, abbrechen (Auftrag zurück in die Queue), weiter zum Packen.
- Pickliste und Lieferschein drucken.

**Scan-Prüfung.** Jeder Artikel wird gescannt (Handscanner oder Kamera). Falscher Artikel und Übermenge werden gemeldet. Erst wenn alles geprüft ist, geht es weiter zum Packen.

**Pick-Run (mehrere Aufträge auf einmal).**

- Mehrere Aufträge auswählen und einen Lauf starten.
- Scan sagt, in welchen Wagen-Slot der Artikel gehört.
- Danach Auftrag für Auftrag packen. Jeder Slot bleibt ein eigener Auftrag.
- Alle Lieferscheine des Laufs auf einmal.

**Im Bild.** Queue → Auftrag antippen → Scan eines Barcodes → grüner Haken → Slot-Anzeige im Pick-Run → Packen.

**Satz.** „Der nächste Auftrag ist schon sortiert. Der Scan sagt, ob die richtige Ware im Karton liegt.“

---

## 6. Packen und Versand

- Packansicht zeigt Lieferadresse und genau das, was in den Karton muss — inklusive Chargen.
- **DHL Inland** (Paket) und **DHL Express** fürs Ausland.
- Gewicht, Nachnahme, Premium-Versand.
- Etikett als PDF, Sendungsnummer, Tracking-Link. Etikett kann neu erzeugt werden.
- Mit dem Etikett wird die Bestellung als verpackt und versendet gebucht: Bestand runter, Shopify bekommt Fulfillment und Tracking.
- Alternativ Abschluss ohne DHL, mit eigener Tracking-Nummer und Versanddienst.
- Abgeschlossene Aufträge bleiben durchsuchbar. Lieferscheine können einzeln oder im Stapel nachgedruckt werden.

**Im Bild.** Packmaske, Gewicht eingeben, Etikett erscheint, Status springt auf gepackt.

**Satz.** „Packen, Etikett, fertig. Shopify weiß im selben Moment, dass das Paket raus ist.“

---

## 7. Lieferschein

Beim Druck wird die Charge fest zugeordnet — ältestes MHD zuerst, in einem Schritt, damit parallele Drucke nicht dieselbe Charge doppelt vergeben. Ein Nachdruck behält dieselbe Charge.

Der Schein ist gestaltbar:

- Briefkopf, Logo, Dokumenttitel, Schriftgröße.
- Spalten: Produkt, Variante, Lagerplatz, SKU, Menge, Charge, MHD.
- Anrede, Einleitung, Hinweis, Grußformel.
- Kundenkommentar und Bestelldatum.

Chargen und MHD stehen auf dem Schein, damit die Lieferung rückverfolgbar bleibt.

**Satz.** „Die älteste Charge geht zuerst raus. Der Kunde sieht sie auf dem Lieferschein.“

---

## 8. Chargen und MHD

Optional. Ohne Chargen arbeitet die App nur mit dem Gesamtbestand pro Variante.

Mit Chargen:

- Charge anlegen mit Nummer, Menge, MHD, Produktionsdatum, Notiz.
- Bestand je Charge, Restmenge, verkauft, Eingang, wer erfasst hat.
- Abgelaufene Chargen markiert. Mindest-Restlaufzeit in Tagen: zu knappe Chargen werden nicht mehr versendet.
- Historie: Wareneingang, Reservierung, Freigabe, Verbrauch, Korrektur, Verkauf.
- Leere und alte Chargen ein- und ausblendbar, Archivieren bucht die Restmenge aus.
- Zuordnung Charge ↔ Auftrag nachvollziehbar: offen oder bereits konsumiert.

**Im Bild.** Eine Variante mit zwei Chargen, die ältere oben. Dann derselbe Artikel auf dem Lieferschein mit dieser Chargennummer.

**Satz.** „Mindesthaltbarkeit ist kein Zettel am Regal. Sie entscheidet, was als Nächstes rausgeht.“

---

## 9. Lagerbestand und Wareneingang

- Jede Variante: physischer Bestand, offene Nachfrage (versandbereit, im Picken, blockiert), Differenz.
- Doppelklick: Name, SKU und Menge ändern. Name und SKU gehen an Shopify.
- Wareneingang und Bestandskorrektur, mit Historie.
- CSV-Export mit und ohne Chargen. CSV-Import setzt den Soll-Bestand je Charge; unbekannte Chargen werden mit MHD neu angelegt.
- Filter und Suche über Produkt, Variante, SKU.

**Satz.** „Was da ist, was schon vergeben ist, was fehlt — in einer Zeile.“

---

## 10. Lagerplätze

- Plätze einzeln oder als Serie anlegen (z. B. A-01 bis A-20), mit Zone und Notiz.
- Jede Variante einem Platz zuordnen. Der Platz steht auf der Pickliste und im Scanner.
- Etiketten mit Name, Lagernummer und Barcode (Code 128), Spaltenzahl wählbar.

**Im Bild.** Etikett kleben, Scanner liest den Platz, die Produkte an diesem Platz erscheinen.

**Satz.** „Jedes Produkt hat einen Platz. Die Pickliste führt genau dorthin.“

---

## 11. Scanner

Ein Feld für USB-/Bluetooth-Scanner oder Kamera.

- Produktbarcode oder SKU: Bestand, reserviert, verfügbar, Lagerplatz.
- Lagerplatz: welche Produkte dort liegen.
- Bestellnummer: direkt zum Auftrag.

Während des Pickens prüft derselbe Scan, ob der Artikel zur Bestellung gehört.

**Satz.** „Scanner oder Handy-Kamera. Ein Code, die richtige Antwort.“

---

## 12. Produkte

- Vollständiger Katalog-Sync aus Shopify im Hintergrund, abbrechbar. Bestände werden nur übernommen, wenn das ausdrücklich gewählt ist.
- Neues Produkt anlegen oder bestehendes bearbeiten und nach Shopify schreiben: Titel, Beschreibung, Galerie, Optionen (Größe, Farbe), Varianten, Preis, Vergleichspreis, SKU, EAN, Einstandspreis, Bestand, Metafelder, Collections, SEO, Status.
- Produktetiketten: Titel, Preis, SKU, Barcode. Kopien, Spalten, Barcodes als PNG. SKU erzeugen oder setzen, EAN kann den Barcode ersetzen.

**Satz.** „Katalog und Lagerbestand in einer Maske. Was du hier änderst, kann direkt im Shop landen.“

---

## 13. Forecast

Prognose je Variante aus der Verkaufshistorie, 90 Tage voraus. Bundle-Verkäufe werden auf die Komponenten umgerechnet — auch aus der Zeit, bevor das Bundle entbündelt wurde.

Das Modell wählt sich selbst:

- saisonal, wenn genug Verlauf da ist,
- sporadisch bei seltenen Verkäufen,
- sonst ein gleitender Durchschnitt.

Die Tabelle zeigt Tagesdurchschnitt, Bedarf im gewählten Horizont, verfügbar, Reichweite in Tagen und Genauigkeit. Was den Horizont nicht deckt, ist als Nachbestellen markiert.

**Satz.** „Nicht raten, was nachbestellt werden muss. Die Reichweite steht in Tagen.“

---

## 14. Automatismen

Regeln laufen lokal auf dem Lagerauftrag. Sie ändern nichts direkt in Shopify.

**Auslöser.** Bestellung importiert, bezahlt, versandbereit, blockiert, Picking gestartet, gepackt, storniert, erstattet, Wareneingang.

**Bedingungen.** Kundenumsatz, Bestellanzahl, Auftragswert, Tags, Prioritäts-Tag, Lieferland, SKUs. Verknüpfbar, Priorität, optional Stopp nach dem ersten Treffer. Vorher testbar (Trockenlauf).

**Aktionen.** Lokales Tag setzen oder entfernen, Priorität setzen, Gratisbeigabe einer Variante, Auftrag anhalten oder freigeben.

**Satz.** „Stammkunde, bestimmtes Land, bestimmte SKU — die Regel hängt das Tag dran, bevor jemand die Liste öffnet.“

---

## 15. Kunden

Aus den synchronisierten Bestellungen: Name, E-Mail, Anzahl, Umsatz, erste und letzte Bestellung. In der Detailansicht Lieferadresse und die komplette Historie.

**Satz.** „Wer bestellt hat, steht da — ohne zweites CRM.“

---

## 16. Standorte

Shopify-Standorte synchronisieren, eigenen Standort anlegen, einen als Standard-Lager setzen. Bestand wird diesem Standort zugeordnet.

---

## 17. Externe Anbindung

API-Schlüssel mit getrennten Rechten:

- Aufträge lesen
- Lagerbestand lesen
- Chargen lesen

Schlüssel werden angelegt und widerrufen. Der Klartext wird nur einmal gezeigt.

**Satz.** „Bestand und Aufträge auch für das System daneben — nur lesend, nur mit Schlüssel.“

---

## 18. Was im Video bewusst kurz bleiben kann

- Testmodus-Banner, wenn der Shop noch nicht live ist.
- Hintergrundjobs (Sync, Nachladen) als kleine Meldung unten rechts, kein Banner mitten auf der Seite.
- Audit auf der Bestellung: jede Bestandsbewegung mit Typ, Menge, Charge und Benutzer.

---

## Sätze zum Schluss

- „Shopify verkauft. Shrymp kommissioniert.“
- „Versandbereit oder warten — pro Auftrag, nicht pro Position.“
- „Älteste Charge zuerst. Belegt auf dem Lieferschein.“
- „Scan, Packen, DHL, Shopify ist informiert.“

## Was das Video nicht behaupten sollte

- Keine Teilversände. Ein Auftrag geht komplett oder gar nicht.
- Chargen werden nicht schon bei der Freigabe festgenagelt, sondern beim Lieferschein.
- Automatismen schreiben keine Shopify-Felder um. Tags, Fulfillment und Bestand laufen über die eigenen Schalter in den Shopify-Einstellungen.
- Die API ist lesend: Aufträge, Bestand, Chargen.
