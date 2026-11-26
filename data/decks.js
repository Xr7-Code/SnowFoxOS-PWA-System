// Starter-Decks für das Lernmodul. Bewusst kurz und überprüfbar gehalten.
export const STARTER_DECKS = [
  {
    id: "allgemein",
    name: "Allgemeinwissen",
    icon: "globe",
    desc: "Ein Fundament aus Geografie, Natur und Alltag.",
    cards: [
      { front: "Welcher Planet ist der Sonne am nächsten?", back: "Merkur." },
      { front: "Wie viele Kontinente gibt es im gängigen Modell?", back: "Sieben: Afrika, Antarktis, Asien, Europa, Nordamerika, Ozeanien/Australien und Südamerika." },
      { front: "Welches Organ produziert Insulin?", back: "Die Bauchspeicheldrüse (Pankreas)." },
      { front: "Welcher Ozean ist der größte?", back: "Der Pazifische Ozean." },
      { front: "Wie viele Minuten hat ein Tag?", back: "1.440 Minuten." },
      { front: "Welche Sprache hat die meisten Muttersprachler:innen?", back: "Mandarin-Chinesisch." },
      { front: "Was ist die Hauptstadt von Kanada?", back: "Ottawa." },
      { front: "Welches chemische Symbol hat Gold?", back: "Au – von lateinisch aurum." }
    ]
  },
  {
    id: "wissenschaft",
    name: "Wissenschaft",
    icon: "sparkles",
    desc: "Physik, Chemie und Biologie in kurzen Antworten.",
    cards: [
      { front: "Was ist die Einheit der elektrischen Spannung?", back: "Das Volt (V)." },
      { front: "Wie schnell ist Licht im Vakuum?", back: "Etwa 299.792 Kilometer pro Sekunde." },
      { front: "Was beschreibt die Relativitätstheorie?", back: "Das Verhältnis von Raum, Zeit, Materie und Gravitation." },
      { front: "Welches Gas nehmen Pflanzen bei der Photosynthese auf?", back: "Kohlenstoffdioxid (CO₂)." },
      { front: "Welchen pH-Wert hat reines Wasser?", back: "Etwa 7 – neutral." },
      { front: "Was ist die kleinste Einheit eines chemischen Elements?", back: "Das Atom." },
      { front: "Wie heißt der Übergang von flüssig zu gasförmig?", back: "Verdampfen (Verdampfung)." },
      { front: "Was ist ein Lichtjahr?", back: "Eine Entfernung: die Strecke, die Licht in einem Jahr zurücklegt." }
    ]
  },
  {
    id: "geschichte",
    name: "Geschichte",
    icon: "book-open",
    desc: "Daten und Begriffe, die man wirklich kennen sollte.",
    cards: [
      { front: "Wann fiel die Berliner Mauer?", back: "Am 9. November 1989." },
      { front: "Welche Zivilisation baute die Pyramiden von Gizeh?", back: "Das Alte Ägypten." },
      { front: "Wer war der erste römische Kaiser?", back: "Augustus (Octavian)." },
      { front: "Wann begann der Erste Weltkrieg?", back: "1914." },
      { front: "Was war die Magna Carta?", back: "Ein englisches Dokument von 1215, das die Macht des Königs begrenzte." },
      { front: "Welche Stadt war das Zentrum des Byzantinischen Reiches?", back: "Konstantinopel – heute Istanbul." },
      { front: "Wann endete der Zweite Weltkrieg in Europa?", back: "Am 8. Mai 1945." },
      { front: "Was war die Hanse?", back: "Ein Handelsbund norddeutscher und nordischer Städte im Mittelalter." }
    ]
  },
  {
    id: "digital",
    name: "Digital & Sicherheit",
    icon: "shield",
    desc: "Praktisches Wissen für ein selbstbestimmtes Netz.",
    cards: [
      { front: "Was ist ein Passwortmanager?", back: "Ein Tool, das Passwörter verschlüsselt speichert und pro Dienst ein eigenes Passwort ermöglicht." },
      { front: "Was bedeutet HTTPS?", back: "Eine verschlüsselte HTTP-Verbindung zwischen Browser und Server." },
      { front: "Was ist Phishing?", back: "Der Versuch, über gefälschte Seiten oder Nachrichten Zugangsdaten zu erbeuten." },
      { front: "Was ist ein Service Worker?", back: "Ein Hintergrundskript, das Web-Apps offlinefähig macht und Ressourcen zwischenspeichert." },
      { front: "Worin unterscheiden sich localStorage und IndexedDB?", back: "localStorage speichert kleine Schlüssel-Wert-Daten; IndexedDB speichert größere strukturierte Daten und Dateien." },
      { front: "Was ist Zwei-Faktor-Authentifizierung?", back: "Ein zweiter, unabhängiger Nachweis beim Login – etwa ein Code aus einer App." },
      { front: "Was ist ein Backup?", back: "Eine Kopie von Daten, die sich zur Wiederherstellung nutzen lässt." },
      { front: "Was bedeutet Open Source?", back: "Der Quellcode ist öffentlich einsehbar und darf je nach Lizenz verändert und weitergegeben werden." }
    ]
  }
];
