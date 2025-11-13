// Server Basis für Kartenbilder (Auszutauschen gegen eigene Kartenbilder falls gewollt)
const BASE = "https://nowaunoweb.azurewebsites.net";

// Image URL zu einer Karte generieren
function cardImageUrl(card) {
  // Defensive guard: falls keine Karte übergeben wurde
  if (!card) {
    console.warn("cardImageUrl: no card provided");
    return "";
  }
  // Colors: Red/Green/Blue/Yellow/Wild müssen den Dateinamen angepasst werden
  const map = { Red: "r", Green: "g", Blue: "b", Yellow: "y", Wild: "w" };
  const c = map[card.Color] || "w"; // Runtime Error vermeiden falls Backend unerwartete Farbe sendet -> Wild

  // Wild Cards verwendet spezielles Bild für Wild Draw 4 und normales Wild
  if (c === "w") {
    const t = (card.Text || "").toString().toUpperCase();
    const isPlus4 = t.includes("4");
    return isPlus4 ? `${BASE}/Content/Cards/wd4.png` : `${BASE}/Content/Cards/wild.png`;
  }

  // Normierung des Texts und Werts der Karte
  const tNorm = (card.Text || "").toString().toUpperCase().replace(/\s+/g, "");
  const v = Number.isFinite(card.Value) ? card.Value : parseInt(card.Value, 10);

  // Action Cards
  if (tNorm === "R" || tNorm === "REVERSE") return `${BASE}/Content/Cards/${c}r.png`;
  if (tNorm === "S" || tNorm === "SKIP")    return `${BASE}/Content/Cards/${c}s.png`;
  if (tNorm === "D2" || tNorm === "DRAW2" || tNorm === "DRAWTWO" || tNorm === "+2")
    return `${BASE}/Content/Cards/${c}d2.png`;

  // Spezifische Werte für Action Cards (Fallback falls Text nicht passt)
  if (v === 10) return `${BASE}/Content/Cards/${c}s.png`;   // Skip
  if (v === 11) return `${BASE}/Content/Cards/${c}r.png`;   // Reverse
  if (v === 12) return `${BASE}/Content/Cards/${c}d2.png`;  // Draw Two

  // Nummernkarten 0-9
  if (v >= 0 && v <= 9) return `${BASE}/Content/Cards/${c}${v}.png`;

  // Fallback: unbekannte Karte
  console.warn("Unrecognized card payload:", card);
  return `${BASE}/Content/Cards/${c}0.png`;
}

// Helper Funktion für Query Selector zur Bequemlichkeit :)
const $ = (sel) => document.querySelector(sel);

// Hilfs-Comparer für Spielernamen (robust gg. Leerzeichen/Case)
function samePlayer(a, b) {
  const norm = (x) => (x ?? "").toString().trim().toLowerCase();
  return norm(a) === norm(b);
}

// Render die oberste Karte (Image)
function renderTopCard(card) {
  // Defensive guard: falls TopCard nicht geliefert wurde (z.B. bei Draw)
  if (!card) {
    console.warn("renderTopCard: no card to render (skipping)");
    return;
  }
  const img = $("#topCardImg");
  img.src = cardImageUrl(card); // Bildquelle setzen
  img.alt = `${card.Color} ${card.Text}`; // Falls Alt Text benötigt wird
}

// Render Spielerhand (Images)
function renderPlayers(players) {
  const root = $("#players");
  root.innerHTML = ""; // leert den div="players" Container um Duplikate zu vermeiden

  players.forEach(p => {
    //Erstellt einen div für jeden Spieler
    const wrapper = document.createElement("div");
    wrapper.style.margin = "10px 0";

    // Erstellt einen div für den Titel mit Spielernamen und Punktzahl
    const title = document.createElement("div");
    title.innerHTML = `<strong>${p.Player}</strong> (Score: ${p.Score ?? 0})`;
    wrapper.appendChild(title);

    // Erstellt einen div für die Hand mit Kartenbildern
    const hand = document.createElement("div");

    // Loopt durch die Karten des Spielers und fügt Bilder hinzu
    (p.Cards || []).forEach(card => { // Falls p.Cards undefiniert ist, wird ein leeres Array verwendet um Fehler zu vermeiden
      const img = document.createElement("img");
      img.src = cardImageUrl(card);
      img.alt = `${card.Color} ${card.Text}`;
      img.width = 60;
      img.style.marginRight = "6px";

      // Nur der aktive Spieler darf Karten klicken
      if (samePlayer(p.Player, window.__nextPlayer)) {
        img.style.cursor = "pointer";
        // DEBUG: Log when we actually attach a handler for this card
        console.log("ATTACH click handler:", { owner: p.Player, card });

        img.addEventListener("click", () => onCardClick(p.Player, card));
      }

      hand.appendChild(img);
    });

    // Fügt die Hand dem Wrapper hinzu und den Wrapper dem Root Container
    wrapper.appendChild(hand);
    root.appendChild(wrapper);
  });
}


// Logik um das Formular zu verarbeiten und die Spielernamen zu validieren
const form = document.getElementById("playerForm");
const errorEl = document.getElementById("formError");

form.addEventListener("submit", (e) => {
  e.preventDefault(); // Browser Default würde die Seite neu laden und Daten verlieren

  // Namen trimmen um unnötige Leerzeichen zu entfernen
  const names = [
    document.getElementById("p1").value.trim(),
    document.getElementById("p2").value.trim(),
    document.getElementById("p3").value.trim(),
    document.getElementById("p4").value.trim()
  ];

  // Prüfen, dass keine leeren Namen dabei sind -> Required im HTML verhindert nicht, dass nur Leerzeichen eingegeben werden
  if (names.some(n => n.length === 0)) {
    showError("Please fill in all player names.");
    return;
  }

  // Auf doppelte Namen prüfen -> Set speichert nur einzigartige Werte
  const unique = new Set(names);
  if (unique.size !== names.length) {
    showError("Please use unique names for each player.");
    return;
  }

  // Alles okay -> Fehlermeldung zurücksetzen. Verhindert Anzeige alter Fehler
  showError("");

  // Fürs Debuggen: Ausgabe in die Konsole
  console.log("Spielernamen okay:", names);

  // Spiel starten
  startGame(names);
});

// Hilfsfunktion für Fehlermeldungen
function showError(msg) {
  errorEl.textContent = msg;
}

// Lokale Gültigkeitsprüfung -> verhindert unnötige Server-Calls
function isPlayable(card, top) {
  if (!top) return true;

  // Treat as Wild if either the color says Wild, or the face clearly is Wild/Draw4 by text or enum value.
  const tCard = (card.Text || "").toString().toUpperCase().replace(/\s+/g, "");
  const vCard = Number.isFinite(card.Value) ? card.Value : parseInt(card.Value, 10);
  const isWildish =
    card.Color === "Wild" ||
    tCard === "WILD" ||
    tCard === "CHANGECOLOR" ||
    tCard.includes("DRAW4") ||
    vCard === 13 || vCard === 14; // Draw4 / ChangeColor per enum

  if (isWildish) return true;

  // Farbvergleich basiert auf der "aktiven Farbe" (bei Wilds vom User gewählt)
  const topColor = window.__activeColor || top.Color;
  const sameColor = card.Color === topColor;

  // Normiere Aktionsbezeichnungen auf kurze Symbole: R, S, D2, Draw4, Wild
  const norm = (t) => {
    const x = (t || "").toString().toUpperCase().replace(/\s+/g, "");
    if (x === "R" || x === "REVERSE") return "R";
    if (x === "S" || x === "SKIP")    return "S";
    if (x === "D2" || x === "DRAW2" || x === "DRAWTWO" || x === "+2") return "D2";
    if (x.includes("DRAW4") || x === "DRAW4" || x === "+4") return "DRAW4";
    if (x === "WILD" || x === "CHANGECOLOR") return "WILD";
    return "";
  };

  // Einheitliche "Face Tokens" für Vergleich erzeugen (Zahlen & Aktionen)
  const faceToken = (c) => {
    const n = norm(c.Text);
    if (n) return n;
    // Zahlen 0-9 aus Text oder Value ableiten
    const fromText = /^\d+$/.test((c.Text || "").toString()) ? parseInt(c.Text, 10) : NaN;
    const fromVal = Number.isFinite(c.Value) ? c.Value : NaN;
    const v = Number.isFinite(fromText) ? fromText : (Number.isFinite(fromVal) ? fromVal : NaN);
    return Number.isFinite(v) ? `N${v}` : "";
  };

  const sameNumberOrAction = faceToken(card) !== "" && faceToken(card) === faceToken(top);
  return sameColor || sameNumberOrAction;
}

// --- Exakte CardFace-Mappings (lt. Doku): 0..9, Draw2=10, Skip=11, Reverse=12, Draw4=13, ChangeColor=14
function valueParam(card) {
  const t = (card.Text || "").toString().toUpperCase().replace(/\s+/g, "");

  // DEBUG: inspect mapping for this card
  console.log("VALMAP in:", JSON.parse(JSON.stringify(card)), "t:", t);

  // Wild family (strings) -> numeric codes 13/14
  if (t.includes("DRAW4") || t === "+4") return 13;             // Draw4
  if (card.Color === "Wild" || t === "WILD" || t === "CHANGECOLOR") return 14; // ChangeColor
  // Non-wild actions -> numeric codes 10/11/12
  if (t === "D2" || t === "DRAW2" || t === "DRAWTWO" || t === "+2") return 10; // Draw2
  if (t === "S" || t === "SKIP")    return 11; // Skip
  if (t === "R" || t === "REVERSE") return 12; // Reverse
  // Number cards 0..9
  if (Number.isFinite(card.Value)) return card.Value;
  const n = /^\d+$/.test((card.Text || "")) ? parseInt(card.Text, 10) : null;
  return Number.isFinite(n) ? n : card.Value;
}

function isWildCard(card) {
  const v = valueParam(card);
  return v === 13 || v === 14; // Draw4 / ChangeColor
}

function equalCard(a, b) {
  if (!a || !b) return false;
  return String(a.Color) === String(b.Color)
      && String(a.Text)  === String(b.Text)
      && String(a.Value) === String(b.Value);
}

// Farbauswahl für Wild-Karten
function pickWildColor() {
  const c = prompt("Choose a color: Red, Green, Blue, Yellow", "Red");
  const norm = (c || "").trim().toLowerCase();
  if (["red","green","blue","yellow"].includes(norm)) {
    return { red:"Red", green:"Green", blue:"Blue", yellow:"Yellow" }[norm];
  }
  return "Red";
}

// Funktion zum Spielen einer Karte

// Funktion zum Spielen einer Karte
async function playCard(playerName, card, chosenWildColor) {
  try {
    const id = window.__gameId;
    if (!id) {
      showError("No active game found.");
      return;
    }

    const value = valueParam(card);       // ALWAYS numeric 0..14 (enum backing int)

    // WICHTIG: bei Wild-Karten die ORIGINALE card.Color verwenden (z.B. "Black"),
    // nicht hart "Wild", sonst findet der Server die Karte nicht in der Hand.
    const color = isWildCard(card)
      ? (card.Color || "Wild")
      : (card.Color || "Red");

    // WildColor ist IMMER erforderlich:
    // - Draw4 / ChangeColor: die gewählte Farbe
    // - sonst: die Farbe der gespielten Karte (niemals leer)
    const wildColor = isWildCard(card) ? (chosenWildColor || "Red") : color;

    const prevTop = window.__topCard;

    // Doku: PUT api/Game/PlayCard/{id}?value={value}&color={color}&wildColor={wildColor}
    const url = `${BASE}/api/Game/PlayCard/${id}`
      + `?value=${encodeURIComponent(String(value))}`
      + `&color=${encodeURIComponent(color)}`
      + `&wildColor=${encodeURIComponent(wildColor)}`
      + `&Player=${encodeURIComponent(playerName)}`; // tolerated and useful on this server

    console.log("PlayCard URL:", url);

    const res = await fetch(url, { method: "PUT" });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      showError("Server rejected the move.");
      console.warn("PlayCard failed (HTTP):", res.status, res.statusText, text);
      return;
    }

    const data = await res.json();
    console.log("Card played successfully:", data);

    // Falls der Server eine Fehlerstruktur zurückgibt (z.B. { error: "IncorrectPlayer" }),
    // NICHT weitermachen, sondern die Meldung anzeigen.
    if (data && data.error) {
      console.warn("PlayCard logical error from server:", data.error);
      showError(data.error);
      return;
    }

    // TopCard sicher nachladen und nur dann lokal entfernen, wenn sie sich geändert hat
    let changed = false;
    try {
      const tcr = await fetch(`${BASE}/api/Game/TopCard/${id}`);
      if (tcr.ok) {
        const tc = await tcr.json();
        if (!equalCard(tc, prevTop)) {
          window.__topCard = tc;
          renderTopCard(tc);
          changed = true;
        }
      }
    } catch {}

    if (!changed) {
      // Aktion wurde offenbar nicht angewendet -> Karte NICHT entfernen, Hinweis anzeigen
      showError("Move did not change the board (server refused the action).");
      return;
    }

    // Nach erfolgreichem Move die aktive Farbe setzen
    if (isWildCard(card)) {
      // Bei Wild/Draw4 gilt die vom User gewählte Farbe
      window.__activeColor = wildColor;
    } else if (window.__topCard) {
      // Sonst einfach die Farbe der obersten Karte
      window.__activeColor = window.__topCard.Color || null;
    }

    // --- NEU: Serverantwort nutzen, um Hände/Scores zu aktualisieren ---
    if (Array.isArray(data.Players)) {
      // Vollständige Spielerliste vom Server (inkl. Strafkarten etc.)
      window.__players = data.Players;
    } else if (data.Player && Array.isArray(data.Cards) && Array.isArray(window.__players)) {
      // Einzelner Spieler wurde zurückgegeben (z.B. der, der Karten ziehen musste)
      const affected = window.__players.find(x => samePlayer(x.Player, data.Player));
      if (affected) {
        affected.Cards = data.Cards;
        if (typeof data.Score === "number") {
          affected.Score = data.Score;
        }
      }
      // Zusätzlich sicherstellen, dass die ausgespielte Karte aus der Hand des aktuellen Spielers entfernt wird
      const current = window.__players.find(x => samePlayer(x.Player, playerName));
      if (current) {
        const idx = (current.Cards || []).findIndex(c =>
          c.Color === card.Color &&
          String(c.Text) === String(card.Text) &&
          String(c.Value) === String(card.Value)
        );
        if (idx >= 0) current.Cards.splice(idx, 1);
      }
    } else if (Array.isArray(window.__players)) {
      // Fallback: nur lokale Entfernung wie bisher
      const p = window.__players.find(x => samePlayer(x.Player, playerName));
      if (p) {
        const idx = (p.Cards || []).findIndex(c =>
          c.Color === card.Color &&
          String(c.Text) === String(card.Text) &&
          String(c.Value) === String(card.Value)
        );
        if (idx >= 0) p.Cards.splice(idx, 1);
      }
    }

    // Nächster Spieler (PlayerResponse)
    const np = data.NextPlayer || data.Player || window.__nextPlayer;
    window.__nextPlayer = np;
    document.getElementById("nextPlayer").textContent = np;

    // Spieler neu rendern
    renderPlayers(window.__players);

  } catch (err) {
    console.error("Error playing card:", err);
    showError("Could not play card. Try again.");
  }
}


// Funktion die aufgerufen wird wenn eine Karte geklickt wird

async function onCardClick(playerName, card) {
  // DEBUG: log as the very first thing, so we see clicks even if blocked/invalid
  console.log("CLICK (raw):", { playerName, card, nextPlayer: window.__nextPlayer, topCard: window.__topCard });

  if (!samePlayer(playerName, window.__nextPlayer)) {
    showError("Not your turn.");
    return;
  }

  // Blockiere das Spielen, wenn das Start-TopCard eine Strafaktion war, die noch "akzeptiert" werden muss
  if (window.__awaitingStartPenalty && samePlayer(playerName, window.__startPenaltyFor)) {
    showError("You must draw to accept the starting penalty.");
    return;
  }

  if (!isPlayable(card, window.__topCard)) {
    showError("Invalid move.");
    return;
  }

  // Optional: enable this alert for a quick visual check
  // if (isWildCard(card)) { alert("Wild detected — will ask for color next."); }

  let wildColor = "";
  if (isWildCard(card)) {
    wildColor = pickWildColor();
  }

  await playCard(playerName, card, wildColor);
}



// Funktion zum Starten des Spiels

async function startGame(names) {
  try {
    // Backend API URL zum Spielstart
    const url = "https://nowaunoweb.azurewebsites.net/api/Game/Start";

    // POST Anfrage an das Backend senden
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(names)
    });

    // Prüfen ob die Antwort erfolgreich war
    if (!response.ok) {
      throw new Error(`Server error: ${response.statusText}`);
    }

    // Antwortdaten parsen
    const data = await response.json();
    console.log("Game started successfully:", data);

    // ----- WICHTIG: ZUERST globale Zustände setzen, DANN rendern! -----
    window.__gameId = data.Id;
    window.__players = data.Players;
    window.__topCard = data.TopCard;
    // "Aktive Farbe" initial auf die Startkarte setzen
    window.__activeColor = window.__topCard?.Color || null;
    // Manche Responses benutzen "NextPlayer", manche "Player"
    window.__nextPlayer = data.NextPlayer || data.Player || names[0];

    // Verstecke das Formular / zeige das Board
    document.getElementById("playerForm").style.display = "none";
    document.getElementById("board").style.display = "block";

    // Setze den nächsten Spieler im UI
    document.getElementById("nextPlayer").textContent = window.__nextPlayer;

    // Jetzt rendern (jetzt ist __nextPlayer schon gesetzt, Karten werden klickbar)
    renderTopCard(window.__topCard);
    renderPlayers(window.__players);

    // --- NEU: Start-Strafkarte erkennen und "Draw erforderlich" markieren ---
    const topT = (window.__topCard?.Text || "").toString().toUpperCase().replace(/\s+/g, "");
    const isStartD2  = (topT === "D2" || topT === "DRAW2" || topT === "DRAWTWO" || topT === "+2");
    const isStartSKIP = (topT === "S" || topT === "SKIP");

    if (isStartD2 || isStartSKIP) {
      window.__awaitingStartPenalty = true;
      window.__startPenaltyFor = window.__nextPlayer; // der betroffene Spieler muss "ziehen"/akzeptieren
      showError(isStartD2
        ? "Starting card is +2. You must draw to accept the penalty."
        : "Starting card is Skip. Press Draw to continue.");
    } else {
      window.__awaitingStartPenalty = false;
      window.__startPenaltyFor = "";
    }

  } catch (error) {
    console.error("Error starting game:", error);
    showError("Failed to start game. Please try again later.");
  }
}

// Karte ziehen Funktion
async function drawCard() {
  try {
    // Hole die GameID
    const id = window.__gameId;
    if (!id) {
      console.error("No game ID found!");
      showError("No active game found.");
      return;
    }

    const url = `https://nowaunoweb.azurewebsites.net/api/Game/DrawCard/${id}`; // Hilfsfunktion für GameID wird hier genutzt
    console.log("Drawing card from:", url);

    // Backend API Aufruf zum Karten ziehen
    const response = await fetch(url, { method: "PUT" });

    if (!response.ok) {
      throw new Error(`Server error: ${response.statusText}`);
    }

    // Antwortdaten parsen
    const data = await response.json();

    console.log("Card drawn successfully:", data);

    // UI aktualisieren
    // Falls der Server nur teilweise antwortet, aktualisieren wir gezielt.
    if (data.NextPlayer) {
      document.getElementById("nextPlayer").textContent = data.NextPlayer;
      window.__nextPlayer = data.NextPlayer;
    } else if (data.Player) {
      document.getElementById("nextPlayer").textContent = data.Player;
      window.__nextPlayer = data.Player;
    }

    // Wenn komplette Spielerdaten + TopCard kommen, komplett neu rendern
    if (data.Players && data.TopCard) {
      renderTopCard(data.TopCard);
      renderPlayers(data.Players);
      window.__players = data.Players;
      window.__topCard = data.TopCard;
      // aktive Farbe auf neue TopCard setzen
      window.__activeColor = window.__topCard?.Color || null;
      // Wenn das ein Start-Penalty-Draw war, nun freigeben
      if (window.__awaitingStartPenalty) {
        window.__awaitingStartPenalty = false;
        window.__startPenaltyFor = "";
        showError(""); // Hinweis entfernen
      }
      return;
    }

    // Falls nur { Player, Card } kommt, Hand dieses Spielers lokal erweitern
    if (data.Player && data.Card && Array.isArray(window.__players)) {
      const p = window.__players.find(x => samePlayer(x.Player, data.Player));
      if (p) {
        p.Cards = p.Cards || [];
        p.Cards.push(data.Card);
      }
      renderPlayers(window.__players);
    }

    // TopCard nachziehen, falls nicht geliefert
    if (!data.TopCard) {
      try {
        const tcr = await fetch(`${BASE}/api/Game/TopCard/${id}`);
        if (tcr.ok) {
          const tc = await tcr.json();
          window.__topCard = tc;
          renderTopCard(tc);
          window.__activeColor = window.__topCard?.Color || null;
        }
      } catch {}
    }

    // Falls das der Start-Penalty-Draw war, nach dem Ziehen freigeben
    if (window.__awaitingStartPenalty) {
      window.__awaitingStartPenalty = false;
      window.__startPenaltyFor = "";
      showError(""); // Hinweis entfernen
    }

  } catch (err) {
    console.error("Error drawing card:", err);
    showError("Could not draw card. Try again.");
  }
}


// Event Listener für den "Draw Card" Button
document.getElementById("drawButton").addEventListener("click", drawCard);


