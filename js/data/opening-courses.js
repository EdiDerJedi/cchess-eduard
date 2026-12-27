// opening-courses.js
//
// Eröffnungskurse. moves enthält die Züge, in geschweiften Klammern steht die Erklärung zum Zug davor.

const COURSES_A = [
  {
    id: "pirc",
    name: "Pirc-Verteidigung",
    side: "b",
    families: ["Pirc Defense", "Modern Defense"],
    intro:
      "Deine meistgespielte Eröffnung mit Schwarz. Du lässt Weiß das Zentrum bauen, stellst den Läufer auf g7 und greifst das Zentrum danach mit …e5 oder …c5 an.",
    lines: [
      {
        id: "klassisch",
        name: "Klassisches System (Sf3 und Le2)",
        intro: "Weiß entwickelt sich ruhig. Du rochierst und stößt dann mit …e5 ins Zentrum.",
        moves: `
          e4 d6 {Hält e5 unter Kontrolle und bereitet …Sf6 vor.}
          d4 Nf6 {Greift e4 an. Weiß muss den Bauern erst decken.}
          Nc3 g6 {Macht Platz für den Läufer auf g7.}
          Nf3 Bg7 {Der Läufer zielt über die lange Diagonale auf d4.}
          Be2 O-O {Erst den König sichern, dann im Zentrum zuschlagen.}
          O-O c6 {Nimmt Weiß die Felder b5 und d5 und bereitet …Sbd7 und …e5 vor.}
          a4 Nbd7 {Der Springer unterstützt den Vorstoß …e5.}
          Be3 e5 {Der typische Gegenstoß. Jetzt hast du auch einen Fuß im Zentrum.}`,
      },
      {
        id: "oesterreich",
        name: "Österreichischer Angriff (f4)",
        intro: "Weiß baut mit f4 ein breites Zentrum. Du greifst es von der Seite mit …c5 an.",
        moves: `
          e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 {Ruhig weiterentwickeln. Das große Zentrum wird später zum Ziel.}
          Nf3 O-O {König in Sicherheit, bevor Weiß mit e5 loslegt.}
          Bd3 Na6 {Der Springer will nach c7 oder b4 und unterstützt …c5.}
          O-O c5 {Angriff auf d4. Das Zentrum von Weiß gerät unter Druck.}
          d5 Bg4 {Fesselt den Springer, der e5 stützt. Danach kommt …Sc7 und …e6.}`,
      },
      {
        id: "150er",
        name: "150er-Angriff (Le3 und Dd2)",
        intro:
          "Weiß will mit Lh6 deinen Läufer tauschen und am Königsflügel angreifen. Du wartest mit …Lg7 und spielst zuerst am Damenflügel.",
        moves: `
          e4 d6 d4 Nf6 Nc3 g6 Be3 c6 {Du lässt den Läufer noch auf f8. So läuft Lh6 ins Leere.}
          Qd2 b5 {Raum am Damenflügel und die Drohung …b4 gegen den Springer.}
          Bd3 Nbd7 {Entwickelt sich und stützt …e5.}
          Nf3 e5 {Gegenstoß im Zentrum, bevor Weiß angreift.}`,
      },
      {
        id: "gabeltrick",
        name: "Gabeltrick gegen Lc4",
        intro: "Stellt Weiß den Läufer früh nach c4, gewinnst du mit einem kleinen Trick das Zentrum zurück.",
        moves: `
          e4 d6 d4 Nf6 Nc3 g6 Bc4 Bg7 {Normal weiterentwickeln.}
          Nf3 O-O {Rochieren. Der Trick klappt erst, wenn dein König sicher steht.}
          O-O Nxe4 {Der Trick: Du gibst den Springer kurz her.}
          Nxe4 d5 {Bauerngabel! Läufer und Springer sind gleichzeitig angegriffen, du holst die Figur zurück.}
          Bd3 dxe4 {Figur zurück, und das weiße Zentrum ist aufgelöst.}
          Bxe4 c5 {Sofort das restliche Zentrum angreifen.}`,
      },
      {
        id: "fruehedame",
        name: "Gegen die frühe Dame (Lc4 und Df3)",
        intro:
          "Viele Gegner auf deiner Stufe versuchen das Schäfermatt. Du deckst f7 nebenbei und jagst die Figuren.",
        moves: `
          e4 d6 Bc4 Nf6 {Der Springer deckt bereits h5 und stellt sich Df3 in den Weg.}
          Qf3 Nc6 {Entwickelt sich und droht …Se5 mit Gabel auf Dame und Läufer.}
          Nc3 Ne5 {Gabel! Dame und Läufer sind angegriffen.}
          Qe2 Nxc4 {Du nimmst das Läuferpaar. Der gefährliche Läufer ist weg.}
          Qxc4 e5 {Jetzt in Ruhe das Zentrum besetzen.}`,
      },
    ],
  },
  {
    id: "italienisch",
    name: "Italienische Partie",
    side: "w",
    families: ["Italian Game", "Giuoco Piano Game"],
    intro:
      "Deine erfolgreichste Eröffnung mit Weiß. Der Läufer auf c4 zielt auf f7, und mit c3 und d4 baust du ein starkes Zentrum.",
    lines: [
      {
        id: "c3d4",
        name: "Hauptlinie mit c3 und d4",
        intro: "Du baust mit c3 und d4 das Zentrum auf und entwickelst dich mit Tempo.",
        moves: `
          e4 {Besetzt das Zentrum und öffnet Läufer und Dame.}
          e5 Nf3 {Greift e5 an und entwickelt sich.}
          Nc6 Bc4 {Der Läufer zielt auf f7, den schwächsten Punkt von Schwarz.}
          Bc5 c3 {Bereitet d4 vor.}
          Nf6 d4 {Zentrum mit Tempo: Der Läufer auf c5 ist angegriffen.}
          exd4 cxd4 {Zwei Bauern im Zentrum, und wieder muss der Läufer ziehen.}
          Bb4+ Bd2 {Das Schach einfach mit Entwicklung abwehren.}
          Bxd2+ Nbxd2 {Mit dem Springer zurückschlagen, er deckt dabei e4.}
          d5 exd5 {Nimm den Bauern. Danach hast du freies Spiel für deine Figuren.}
          Nxd5 O-O {König sicher, als Nächstes kommt der Turm nach e1.}`,
      },
      {
        id: "fegatello",
        name: "Zweispringerspiel: Fegatello-Angriff",
        intro:
          "Spielt Schwarz 3…Sf6, greifst du mit Sg5 sofort f7 an. Nimmt Schwarz auf d5 mit dem Springer zurück, opferst du auf f7.",
        moves: `
          e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 {Springer und Läufer greifen zusammen f7 an.}
          d5 exd5 {Bauer nehmen. Der Läufer schaut weiter auf f7.}
          Nxd5 Nxf7 {Das Opfer! Der König muss ins Freie.}
          Kxf7 Qf3+ {Schach und zugleich Angriff auf den Springer d5.}
          Ke6 Nc3 {Noch ein Angreifer auf den gefesselten Springer d5.}
          Ncb4 O-O {König in Sicherheit, der Turm kommt gleich ins Spiel.}
          c6 d4 {Öffnet das Zentrum gegen den König auf e6.}`,
      },
      {
        id: "sa5",
        name: "Zweispringerspiel: Schwarz spielt 5…Sa5",
        intro:
          "Die bessere Verteidigung von Schwarz. Du bleibst einen Bauern vorn und ziehst dich geordnet zurück.",
        moves: `
          e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ {Der Läufer weicht mit Schach aus.}
          c6 dxc6 {Bauer nehmen, du bleibst Material vorn.}
          bxc6 Be2 {Zurück auf ein sicheres Feld. Der Läufer deckt auch g4.}
          h6 Nf3 {Der Springer geht zurück, alles ist gedeckt.}
          e4 Ne5 {Das beste Feld. Von hier stört der Springer Schwarz.}`,
      },
      {
        id: "pianissimo",
        name: "Ruhige Variante mit d3",
        intro: "Ohne frühes d4. Du entwickelst alles, rochierst und bereitest d4 in Ruhe vor.",
        moves: `
          e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 {Deckt e4 sicher. Der Plan d4 kommt später.}
          d6 O-O {König in Sicherheit.}
          O-O Re1 {Der Turm stützt e4 und macht f1 für den Springer frei.}
          a6 Bb3 {Der Läufer weicht …b5 und …Sa5 schon vorher aus.}
          Ba7 h3 {Nimmt dem Läufer das Feld g4 und verhindert die Fesselung.}`,
      },
      {
        id: "sd4falle",
        name: "Die Falle 3…Sd4",
        intro:
          "Schwarz hofft, dass du auf e5 nimmst. Dann käme …Dg5 mit Doppelangriff. Tausche stattdessen einfach den Springer.",
        moves: `
          e4 e5 Nf3 Nc6 Bc4 Nd4 Nxd4 {Nicht auf e5 nehmen! Einfach den Springer tauschen.}
          exd4 O-O {Schnell rochieren. Du bist in der Entwicklung weit voraus.}
          Nf6 Re1 {Stützt e4 und stellt den Turm auf die e-Linie.}
          d6 c3 {Greift den vorgerückten Bauern an und öffnet das Zentrum.}`,
      },
    ],
  },
  {
    id: "carokann",
    name: "Caro-Kann",
    side: "b",
    families: ["Caro Kann Defense"],
    intro:
      "Solide Verteidigung gegen e4. Du stützt …d5 mit …c6 und bringst den Läufer nach draußen, bevor du …e6 spielst.",
    lines: [
      {
        id: "vorstoss",
        name: "Vorstoßvariante (3.e5)",
        intro: "Weiß schließt das Zentrum. Du entwickelst den Läufer nach f5 und greifst dann d4 mit …c5 an.",
        moves: `
          e4 c6 {Bereitet …d5 vor. Der Bauer kann auf d5 zurückschlagen.}
          d4 d5 {Greift e4 an.}
          e5 Bf5 {Der Läufer kommt raus, bevor …e6 ihn einsperrt.}
          Nf3 e6 {Stützt d5 und öffnet den Läufer f8.}
          Be2 c5 {Angriff auf die Bauernkette an ihrer Basis d4.}
          O-O Nc6 {Noch mehr Druck auf d4.}
          c3 cxd4 {Öffnet die c-Linie.}
          cxd4 Nge7 {Der Springer will nach f5 oder c6 und greift weiter d4 an.}`,
      },
      {
        id: "abtausch",
        name: "Abtauschvariante (3.exd5)",
        intro: "Symmetrische Struktur. Du entwickelst dich natürlich und bringst den Läufer nach g4.",
        moves: `
          e4 c6 d4 d5 exd5 cxd5 {Mit dem c-Bauern zurückschlagen. Du behältst einen Bauern im Zentrum.}
          Bd3 Nc6 {Greift d4 an.}
          c3 Nf6 {Normale Entwicklung.}
          Bf4 Bg4 {Der Läufer kommt raus und stört die weiße Dame.}
          Qb3 Qd7 {Deckt b7 und hält den Läufer g4 gedeckt.}
          Nd2 e6 {Jetzt erst …e6, der Läufer ist ja schon draußen.}
          Ngf3 Bxf3 {Tauscht den Springer, bevor er nach e5 springt.}
          Nxf3 Bd6 {Bietet den Tausch der Läufer an und macht die Rochade frei.}`,
      },
      {
        id: "klassisch",
        name: "Klassische Variante (3.Sc3)",
        intro: "Du tauschst auf e4 und entwickelst den Läufer mit Tempo.",
        moves: `
          e4 c6 d4 d5 Nc3 dxe4 {Löst die Spannung im Zentrum auf.}
          Nxe4 Bf5 {Entwicklung mit Angriff auf den Springer.}
          Ng3 Bg6 {Der Läufer bleibt auf der guten Diagonale.}
          h4 h6 {Macht dem Läufer das Feld h7 frei. Sonst fängt h5 ihn.}
          Nf3 Nd7 {Nimmt dem Springer das Feld e5.}
          h5 Bh7 {Zurück auf das vorbereitete Feld.}
          Bd3 Bxd3 {Tauscht den starken weißen Läufer.}
          Qxd3 e6 {Solide Stellung ohne Schwächen.}`,
      },
      {
        id: "zweispringer",
        name: "Zweispringer-Variante (Sc3 und Sf3)",
        intro: "Weiß entwickelt beide Springer. Du fesselst mit …Lg4 und tauschst.",
        moves: `
          e4 c6 Nc3 d5 {Trotzdem …d5. Der Bauer c6 stützt ihn.}
          Nf3 Bg4 {Fesselt den Springer und entwickelt den Läufer vor …e6.}
          h3 Bxf3 {Tauschen statt zurückweichen. Das spart Zeit.}
          Qxf3 e6 {Stützt d5. Dein schlechter Läufer ist schon getauscht.}
          d4 Nf6 {Entwickelt sich und greift e4 an.}
          Bd3 dxe4 {Löst das Zentrum auf.}
          Nxe4 Nxe4 {Vereinfacht die Stellung.}
          Qxe4 Nd7 {Der Springer geht nach f6 und vertreibt die Dame mit Tempo.}`,
      },
    ],
  },
  {
    id: "skandinavisch",
    name: "Skandinavische Verteidigung",
    side: "b",
    families: ["Scandinavian Defense"],
    intro: "Du greifst e4 sofort an. Deine Dame kommt früh ins Spiel und stellt sich auf a5 sicher hin.",
    lines: [
      {
        id: "haupt",
        name: "Hauptlinie mit …Da5",
        intro: "Dame nach a5, dann …Sf6, …c6 und …Lf5. Der Bauer c6 gibt der Dame einen Rückweg.",
        moves: `
          e4 d5 {Greift e4 sofort an.}
          exd5 Qxd5 {Die Dame schlägt zurück.}
          Nc3 Qa5 {Weg vom Angriff. Auf a5 steht die Dame sicher und aktiv.}
          d4 Nf6 {Entwicklung zuerst.}
          Nf3 c6 {Wichtig: Der Rückweg für die Dame nach c7 oder d8.}
          Bc4 Bf5 {Der Läufer kommt raus, bevor …e6 folgt.}
          Bd2 e6 {Solide. Der Läufer f8 wird frei.}
          Qe2 Bb4 {Fesselt den Springer und nimmt Weiß die Drohung Sd5.}
          O-O-O Nbd7 {Alles entwickelt. Als Nächstes rochierst du.}`,
      },
      {
        id: "sd5",
        name: "Der Trick Sd5",
        intro: "Mit Ld2 droht Weiß einen Abzug gegen deine Dame. Kenne die richtige Antwort.",
        moves: `
          e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6 Nd5 Qd8 {Zurück nach d8. Dank …c6 war der Weg frei.}
          Nxf6+ Qxf6 {Mit der Dame schlagen hält die Bauern heil.}`,
      },
      {
        id: "e5",
        name: "Weiß spielt 2.e5",
        intro: "Weiß schiebt vorbei. Du bekommst eine Art Französisch, aber mit dem guten Läufer draußen.",
        moves: `
          e4 d5 e5 Bf5 {Erst den Läufer raus.}
          d4 e6 {Dann die Bauernkette aufbauen.}
          Nf3 c5 {Angriff auf d4.}
          c3 Nc6 {Mehr Druck auf d4.}
          Be2 Qb6 {Die Dame schaut auf b2 und d4.}`,
      },
      {
        id: "d3",
        name: "Weiß spielt 2.d3",
        intro: "Das hattest du zuletzt auf dem Brett. Du tauschst die Damen, Weiß verliert die Rochade.",
        moves: `
          e4 d5 d3 dxe4 {Nimm den Bauern.}
          dxe4 Qxd1+ {Damentausch. Der weiße König muss schlagen und kann nicht mehr rochieren.}
          Kxd1 e5 {Besetzt das Zentrum und öffnet den Läufer.}
          Nf3 Bd6 {Deckt e5.}
          Bc4 Nf6 {Greift e4 an und macht die Rochade bereit.}`,
      },
      {
        id: "sc3",
        name: "Weiß spielt 2.Sc3",
        intro: "Weiß deckt e4 mit dem Springer. Du schiebst vorbei und gewinnst Raum.",
        moves: `
          e4 d5 Nc3 d4 {Mit Tempo vorbei. Der Springer muss weg.}
          Nce2 e5 {Stützt d4 und besetzt das Zentrum.}
          Ng3 Be6 {Entwickelt den Läufer auf eine gute Diagonale.}
          Nf3 f6 {Deckt e5 fest ab.}`,
      },
    ],
  },
  {
    id: "london",
    name: "Londoner System",
    side: "w",
    families: ["Queens Pawn Opening", "London System"],
    intro:
      "Dein Aufbau mit d4 und Lf4. Fast immer dieselben Züge: Lf4, e3, Sf3, c3, Sbd2, Ld3. Leicht zu lernen und sehr solide.",
    lines: [
      {
        id: "grund",
        name: "Grundaufbau",
        intro: "Der Standardaufbau gegen …d5 und …e6. Am Ende springt der Springer nach e5.",
        moves: `
          d4 {Besetzt das Zentrum.}
          d5 Bf4 {Der Läufer kommt raus, bevor e3 ihn einsperrt.}
          Nf6 e3 {Stützt d4 und öffnet den Läufer f1.}
          e6 Nf3 {Kontrolliert e5.}
          c5 c3 {Hält d4 fest, egal was Schwarz tauscht.}
          Nc6 Nbd2 {Der Springer stützt e4 und f3.}
          Bd6 Bg3 {Lass Schwarz tauschen. Dann öffnet sich die h-Linie für deinen Turm.}
          O-O Bd3 {Der Läufer zielt auf h7.}
          b6 Ne5 {Der Vorposten. Danach kommt f4 und ein Angriff am Königsflügel.}`,
      },
      {
        id: "kid",
        name: "Gegen den Aufbau mit …g6",
        intro:
          "Gegen das Fianchetto spielst du Le2 statt Ld3 und h3, damit dein Läufer ein Rückzugsfeld hat.",
        moves: `
          d4 Nf6 Bf4 {Derselbe Aufbau wie immer.}
          g6 e3 {Stützt d4 und öffnet den Läufer f1.}
          Bg7 Nf3 {Entwickeln und e5 kontrollieren.}
          O-O Be2 {Auf d3 würde der Läufer nur auf g6 beißen. e2 ist hier besser.}
          d6 h3 {Sichert dem Läufer f4 das Feld h2 gegen …Sh5.}
          c5 c3 {Hält das Zentrum fest.}
          b6 O-O {König sicher.}
          Bb7 Nbd2 {Alles entwickelt. Jetzt kannst du mit a4 oder Te1 weiterspielen.}`,
      },
      {
        id: "lf5",
        name: "Schwarz kopiert mit …Lf5",
        intro: "Zieht Schwarz den Läufer früh raus, wird b7 schwach. Greif mit c4 und Db3 an.",
        moves: `
          d4 d5 Bf4 Bf5 e3 {Wie gewohnt: d4 stützen.}
          e6 c4 {Angriff auf d5. Der Läufer c8 fehlt Schwarz jetzt am Damenflügel.}
          Nf6 Qb3 {Greift b7 an, das der Läufer nicht mehr deckt.}
          Qc8 Nc3 {Mehr Druck auf d5.}
          c6 Nf3 {Ruhig fertig entwickeln. Du stehst angenehm.}`,
      },
      {
        id: "db6",
        name: "Gegen …c5 und …Db6",
        intro: "Schwarz greift b2 an. Biete den Damentausch an und weiche dann richtig aus.",
        moves: `
          d4 d5 Bf4 Nf6 e3 c5 c3 {Hält d4 fest, bevor Schwarz mit …Db6 Druck macht.}
          Nc6 Nf3 {Entwickelt und deckt d4 noch einmal.}
          Qb6 Qb3 {Deckt b2 und bietet den Damentausch an.}
          c4 Qc2 {Ausweichen. Die Dame bleibt auf der Diagonale nach h7.}
          Bf5 Qc1 {Nicht auf f5 nehmen! Nach …Dxb2 geht dein Turm auf a1 verloren.}
          e6 Nbd2 {Entwickeln und e4 vorbereiten.}`,
      },
    ],
  },
  {
    id: "koenigsindisch",
    name: "Königsindisch",
    side: "b",
    families: ["Indian Game", "Kings Indian Defense"],
    intro:
      "Gegen d4 spielst du denselben Aufbau wie im Pirc: …Sf6, …g6, …Lg7, …d6, Rochade. Danach kommt …e5.",
    lines: [
      {
        id: "haupt",
        name: "Klassische Hauptlinie",
        intro: "Weiß schließt das Zentrum mit d5. Du greifst am Königsflügel mit …f5 an.",
        moves: `
          d4 Nf6 {Verhindert e4 und hält alles flexibel.}
          c4 g6 {Platz für den Läufer.}
          Nc3 Bg7 {Der Läufer auf der langen Diagonale.}
          e4 d6 {Stoppt e5 und bereitet …e5 vor.}
          Nf3 O-O {König in Sicherheit.}
          Be2 e5 {Der Gegenstoß. Der Bauer ist indirekt gedeckt.}
          O-O Nc6 {Druck auf d4. Weiß muss sich entscheiden.}
          d5 Ne7 {Der Springer geht zum Königsflügel.}
          Ne1 Nd7 {Macht dem f-Bauern den Weg frei.}
          Nd3 f5 {Dein Angriff am Königsflügel beginnt.}`,
      },
      {
        id: "abtausch",
        name: "Abtauschvariante",
        intro: "Weiß tauscht auf e5 und die Damen. Das Endspiel ist für dich völlig in Ordnung.",
        moves: `
          d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 dxe5 dxe5 {Zurückschlagen.}
          Qxd8 Rxd8 {Der Turm steht auf der offenen Linie gut.}
          Bg5 Re8 {Geht aus der Fesselung und deckt e5.}
          Nd5 Nxd5 {Den starken Springer sofort tauschen.}
          cxd5 c6 {Greift den Bauern an und öffnet deine Figuren.}`,
      },
      {
        id: "london",
        name: "Gegen das Londoner System",
        intro: "Gegen Lf4 bereitest du …e5 mit …Sbd7 und …De8 vor.",
        moves: `
          d4 Nf6 Bf4 g6 {Dein gewohnter Aufbau funktioniert auch hier.}
          e3 Bg7 {Läufer auf die lange Diagonale.}
          Nf3 O-O {König in Sicherheit.}
          Be2 d6 {Kontrolliert e5.}
          O-O Nbd7 {Stützt …e5.}
          h3 Qe8 {Die Dame hilft bei …e5 und geht aus der d-Linie.}
          c4 e5 {Geschafft. Der Läufer f4 muss weichen.}`,
      },
      {
        id: "colle",
        name: "Weiß spielt ruhig mit e3",
        intro: "Ohne c4 hat Weiß wenig Druck. Du baust dich auf und spielst …e5.",
        moves: `
          d4 Nf6 Nf3 g6 {Dein gewohnter Aufbau.}
          e3 Bg7 {Läufer auf die lange Diagonale.}
          Bd3 O-O {König in Sicherheit.}
          O-O d6 {Kontrolliert e5 und bereitet den Gegenstoß vor.}
          c3 Nbd7 {Bereitet …e5 vor.}
          e4 e5 {Gleichstand im Zentrum, deine Stellung ist gesund.}`,
      },
    ],
  },
  {
    id: "alapin",
    name: "Gegen Sizilianisch: Alapin",
    side: "w",
    families: ["Sicilian Defense"],
    intro: "Gegen 1…c5 spielst du mit 2.c3 deinen gewohnten Plan: c3 und d4 für ein starkes Zentrum.",
    lines: [
      {
        id: "d5",
        name: "Schwarz spielt 2…d5",
        intro: "Schwarz holt die Dame früh raus. Du bekommst ein freies Spiel mit einem Einzelbauern auf d4.",
        moves: `
          e4 {Wie immer: Zentrum besetzen.}
          c5 c3 {Bereitet d4 vor. Nach …cxd4 schlägst du mit dem Bauern zurück.}
          d5 exd5 {Nimm den Bauern.}
          Qxd5 d4 {Zentrum besetzen. Sc3 geht wegen des Bauern c3 nicht, aber das macht nichts.}
          Nf6 Nf3 {Entwickeln und d4 decken.}
          e6 Bd3 {Der Läufer zielt auf den Königsflügel.}
          Nc6 O-O {König sicher.}
          cxd4 cxd4 {Jetzt ist c3 frei für den Springer.}
          Be7 Nc3 {Entwicklung mit Tempo gegen die Dame.}`,
      },
      {
        id: "sf6",
        name: "Schwarz spielt 2…Sf6",
        intro: "Schwarz greift e4 an. Du schiebst vorbei und jagst den Springer.",
        moves: `
          e4 c5 c3 Nf6 e5 {Vorbei mit Tempo. Der Springer muss ziehen.}
          Nd5 d4 {Zentrum aufbauen.}
          cxd4 Nf3 {Erst entwickeln. Den Bauern holst du gleich zurück.}
          Nc6 cxd4 {Jetzt zurückschlagen.}
          d6 Bc4 {Greift den Springer d5 an.}
          Nb6 Bb5 {Fesselt den Springer c6 und hält den Druck.}`,
      },
      {
        id: "d6",
        name: "Schwarz spielt 2…d6",
        intro: "Schwarz lässt dich das Zentrum bauen. Nimm es und halte es fest.",
        moves: `
          e4 c5 c3 d6 d4 {Das volle Zentrum.}
          Nf6 Bd3 {Deckt e4 und entwickelt sich.}
          cxd4 cxd4 {Zwei Bauern nebeneinander im Zentrum.}
          g6 Nf3 {Entwickeln.}
          Bg7 h3 {Verhindert …Lg4.}
          O-O O-O {König sicher.}
          Nc6 Nc3 {Alles steht ideal.}`,
      },
      {
        id: "e6",
        name: "Schwarz spielt 2…e6",
        intro: "Es entsteht eine Art Französisch. Du gewinnst Raum mit e5 und stützt d4.",
        moves: `
          e4 c5 c3 e6 d4 {Zentrum besetzen.}
          d5 e5 {Raumgewinn. Die Bauernkette zeigt auf den Königsflügel.}
          Nc6 Nf3 {Deckt d4.}
          Qb6 a3 {Bereitet b4 vor und nimmt Schwarz den Druck auf d4.}
          Nh6 b4 {Raum am Damenflügel. Der Läufer kommt nach b2.}
          cxd4 cxd4 {Zurückschlagen.}
          Nf5 Bb2 {Deckt d4 ein weiteres Mal. Dein Zentrum hält.}`,
      },
    ],
  },
];

const COURSES_B = [
  {
    id: "drache",
    name: "Sizilianisch: Drachenvariante",
    side: "b",
    families: ["Sicilian Defense"],
    intro:
      "Mit Schwarz gegen 1.e4. Dein Läufer auf g7 ist der „Drachenläufer“: Er zielt über die lange Diagonale auf den weißen Damenflügel. Dazu kommt Druck über die halboffene c-Linie. Weiß greift oft am Königsflügel an, du am Damenflügel.",
    lines: [
      {
        id: "klassisch",
        name: "Klassisch (Weiß spielt Le2)",
        intro: "Weiß rochiert kurz und spielt ruhig. Du entwickelst alles und bereitest …d5 vor.",
        moves: `
          e4 c5 {Kämpft um d4, ohne …e5 zu spielen. So entsteht eine unsymmetrische Stellung mit Chancen für beide.}
          Nf3 d6 {Kontrolliert e5 und macht den Weg für den Springer nach f6 frei.}
          d4 cxd4 {Du tauschst einen Flügelbauern gegen einen Zentrumsbauern und bekommst die halboffene c-Linie.}
          Nxd4 Nf6 {Greift e4 an. Weiß muss mit dem Springer decken und kann nicht mehr c4 spielen.}
          Nc3 g6 {Der Drachenzug. Der Läufer kommt nach g7 auf die lange Diagonale.}
          Be2 Bg7 {Der Drachenläufer zielt über d4 bis nach b2.}
          O-O O-O {König in Sicherheit.}
          Be3 Nc6 {Entwickelt sich und drückt auf d4.}
          Nb3 Be6 {Der Läufer kontrolliert c4 und d5 und bereitet den Vorstoß …d5 vor.}
          f4 Qc8 {Die Dame deckt den Läufer, bremst f5 und macht d8 für den Turm frei.}`,
      },
      {
        id: "jugo-lc4",
        name: "Jugoslawischer Angriff mit 9.Lc4",
        intro:
          "Die schärfste Variante. Weiß rochiert lang und stürmt mit dem h-Bauern. Du greifst über die c-Linie an und stoppst den Sturm mit …h5.",
        moves: `
          e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 {Normal entwickeln. Spiel hier nie …Sg4: Darauf käme Lb5+ und du verlierst Material.}
          f3 O-O {Rochieren. Weiß will lang rochieren und am Königsflügel stürmen.}
          Qd2 Nc6 {Entwickelt sich und drückt auf d4.}
          Bc4 Bd7 {Verbindet Dame und Turm. Der Turm soll auf die c-Linie.}
          O-O-O Rc8 {Der Turm zielt auf c4 und c3. Dein Angriff läuft über die c-Linie.}
          Bb3 Ne5 {Der Springer will nach c4 und dort den wichtigen weißen Läufer abtauschen.}
          h4 h5 {Stoppt den Bauernsturm. Ohne …h5 ist Weiß zu schnell an deinem König.}`,
      },
      {
        id: "jugo-000",
        name: "Jugoslawischer Angriff mit 9.0-0-0",
        intro: "Verzichtet Weiß auf Lc4, schlägst du sofort im Zentrum mit …d5 zu.",
        moves: `
          e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 O-O-O d5 {Der Befreiungsschlag im Zentrum, bevor der weiße Angriff rollt.}
          exd5 Nxd5 {Zurückschlagen. Die Diagonale deines Läufers ist jetzt offen.}
          Nxc6 bxc6 {Die b-Linie öffnet sich gegen den weißen König.}
          Bd4 e5 {Vertreibt den Läufer. Deinen Drachenläufer willst du nicht tauschen.}
          Bc5 Be6 {Weiterentwickeln. Schlägt Weiß den Turm f8, bekommst du starken Angriff auf den schwarzen Feldern.}`,
      },
      {
        id: "levenfish",
        name: "Levenfish-Angriff (6.f4)",
        intro: "Weiß droht sofort e5. Die richtige Reihenfolge entschärft das.",
        moves: `
          e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 f4 Nc6 {Wichtig: erst den Springer entwickeln. Auf 6…Lg7 käme e5 mit Ärger.}
          Nxc6 bxc6 {Verstärkt dein Zentrum.}
          e5 Nd7 {Weicht aus und greift den Bauern e5 an.}
          exd6 exd6 {Zurückschlagen. Die Stellung ist ausgeglichen.}
          Be3 Be7 {Solide. Du rochierst als Nächstes.}`,
      },
      {
        id: "fianchetto",
        name: "Fianchetto (6.g3)",
        intro: "Weiß spielt ruhig mit g3 und Lg2. Du tauschst auf d4 und entwickelst dich mit Tempo.",
        moves: `
          e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 g3 Nc6 {Druck auf d4.}
          Bg2 Nxd4 {Tauschen. So lockst du die weiße Dame nach d4.}
          Qxd4 Bg7 {Entwicklung mit Drohung: Jeder Abzug des Springers f6 greift jetzt die Dame an.}
          O-O O-O {König in Sicherheit.}`,
      },
      {
        id: "gabeltrick",
        name: "Gabeltrick gegen 6.Lc4",
        intro:
          "Stellt Weiß den Läufer ungedeckt nach c4 und rochiert, gewinnst du mit einem kleinen Trick das Zentrum.",
        moves: `
          e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Bc4 Bg7 {Normal weiterentwickeln.}
          O-O O-O {Rochieren. Der Trick klappt erst, wenn dein König sicher steht.}
          h3 Nxe4 {Der Trick: Du gibst den Springer kurz her.}
          Nxe4 d5 {Bauerngabel! Läufer und Springer sind gleichzeitig angegriffen, du holst die Figur zurück.}
          Bd3 dxe4 {Figur zurück. Und jetzt schau auf den Springer d4.}
          Bxe4 Qxd4 {Der Springer war zweimal angegriffen, aber nur einmal gedeckt.}
          Qxd4 Bxd4 {Du hast eine Figur mehr.}`,
      },
    ],
  },
];

/** Alle Kurse in der Reihenfolge der Anzeige. */
export const OPENING_COURSES = [
  ...COURSES_B,
  ...["italienisch", "pirc", "skandinavisch", "carokann", "alapin", "london", "koenigsindisch"].map((item) =>
    COURSES_A.find((entry) => entry.id === item),
  ),
];
