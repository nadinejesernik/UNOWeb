// Server Basis for card images and API calls
const BASE = "https://nowaunoweb.azurewebsites.net";

// generate card image URL based on card properties
function cardImageUrl(card) {
  // Defensive guard in case no card is provided
  if (!card) {
    console.warn("cardImageUrl: no card provided");
    return "";
  }
  // Colors: Red/Green/Blue/Yellow/Wild ned to be mapped to r/g/b/y/w
  const map = { Red: "r", Green: "g", Blue: "b", Yellow: "y", Wild: "w" };
  const c = map[card.Color] || "w"; // avoid undefined colors

  // Wild Cards use special images
  if (c === "w") {
    const t = (card.Text || "").toString().toUpperCase();
    const isPlus4 = t.includes("4");
    return isPlus4 ? `${BASE}/Content/Cards/wd4.png` : `${BASE}/Content/Cards/wild.png`;
  }

  // text and value normalization
  const tNorm = (card.Text || "").toString().toUpperCase().replace(/\s+/g, "");
  const v = Number.isFinite(card.Value) ? card.Value : parseInt(card.Value, 10);

  // Action Cards
  if (tNorm === "R" || tNorm === "REVERSE") return `${BASE}/Content/Cards/${c}r.png`;
  if (tNorm === "S" || tNorm === "SKIP")    return `${BASE}/Content/Cards/${c}s.png`;
  if (tNorm === "D2" || tNorm === "DRAW2" || tNorm === "DRAWTWO" || tNorm === "+2")
    return `${BASE}/Content/Cards/${c}d2.png`;

  // Specific Value Mappings
  if (v === 10) return `${BASE}/Content/Cards/${c}s.png`;   // Skip
  if (v === 11) return `${BASE}/Content/Cards/${c}r.png`;   // Reverse
  if (v === 12) return `${BASE}/Content/Cards/${c}d2.png`;  // Draw Two

  // 0-9
  if (v >= 0 && v <= 9) return `${BASE}/Content/Cards/${c}${v}.png`;

  // unrecognized card
  console.warn("Unrecognized card:", card);
  return `${BASE}/Content/Cards/${c}0.png`;
}

// Helper Function for querySelector
const $ = (sel) => document.querySelector(sel);

// helpers to compare player names (case-insensitive, trimmed)
function samePlayer(a, b) {
  const norm = (x) => (x ?? "").toString().trim().toLowerCase();
  return norm(a) === norm(b);
}

// Render Top Card
function renderTopCard(card) {
  // Defensive guard in case no card is provided
  if (!card) {
    console.warn("renderTopCard: no card to render (skipping)");
    return;
  }
  const img = $("#topCardImg");
  img.src = cardImageUrl(card); // set image source
  img.alt = `${card.Color} ${card.Text}`; // in case image fails to load
}

// Render Player Hands
function renderPlayers(players) {
  const root = $("#players");
  root.innerHTML = ""; // leert den div="players" Container um Duplikate zu vermeiden

  players.forEach(p => {
    //create a wrapper div for each player
    const wrapper = document.createElement("div");
    wrapper.style.margin = "10px 0";

    // create a title div for player name and score
    const title = document.createElement("div");
    title.innerHTML = `<strong>${p.Player}</strong> (Score: ${p.Score ?? 0})`;
    wrapper.appendChild(title);

    // create a div to hold the player's hand with cards
    const hand = document.createElement("div");

    // Loopt through each card in the player's hand
    (p.Cards || []).forEach(card => { // in case p.Cards is undefined use empty array to avoid errors
      const img = document.createElement("img");
      img.src = cardImageUrl(card);
      img.alt = `${card.Color} ${card.Text}`;
      img.width = 60;
      img.style.marginRight = "6px";

      // only attach click handler if it's this player's turn
      if (samePlayer(p.Player, window.__nextPlayer)) {
        img.style.cursor = "pointer";
        // DEBUG: Log when we actually attach a handler for this card
        console.log("ATTACH click handler:", { owner: p.Player, card });

        img.addEventListener("click", () => onCardClick(p.Player, card));
      }

      hand.appendChild(img);
    });

    // add the hand to the wrapper and then to the root
    wrapper.appendChild(hand);
    root.appendChild(wrapper);
  });
}


// Logic for handling the player form submission
const form = document.getElementById("playerForm");
const errorEl = document.getElementById("formError");

form.addEventListener("submit", (e) => {
  e.preventDefault(); // Browser Default would reload the page

  // trim whitespace from names
  const names = [
    document.getElementById("p1").value.trim(),
    document.getElementById("p2").value.trim(),
    document.getElementById("p3").value.trim(),
    document.getElementById("p4").value.trim()
  ];

  // verify all names are filled
  if (names.some(n => n.length === 0)) {
    showError("Please fill in all player names.");
    return;
  }

  // check for unique names -> set removes duplicates
  const unique = new Set(names);
  if (unique.size !== names.length) {
    showError("Please use unique names for each player.");
    return;
  }

  // reset error message
  showError("");

  // DEBUG: log player names
  console.log("Spielernamen okay:", names);

  // start game with provided names
  startGame(names);
});

// helper to show error messages
function showError(msg) {
  errorEl.textContent = msg;
}

// local function to check if a card is playable on top of another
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

  // colour match is based on active color if set (after Wild play), otherwise top card color
  const topColor = window.__activeColor || top.Color;
  const sameColor = card.Color === topColor;

  // Normalize action texts for comparison
  const norm = (t) => {
    const x = (t || "").toString().toUpperCase().replace(/\s+/g, "");
    if (x === "R" || x === "REVERSE") return "R";
    if (x === "S" || x === "SKIP")    return "S";
    if (x === "D2" || x === "DRAW2" || x === "DRAWTWO" || x === "+2") return "D2";
    if (x.includes("DRAW4") || x === "DRAW4" || x === "+4") return "DRAW4";
    if (x === "WILD" || x === "CHANGECOLOR") return "WILD";
    return "";
  };

  // unique token for number or action cards
  const faceToken = (c) => {
    const n = norm(c.Text);
    if (n) return n;
    // get number value
    const fromText = /^\d+$/.test((c.Text || "").toString()) ? parseInt(c.Text, 10) : NaN;
    const fromVal = Number.isFinite(c.Value) ? c.Value : NaN;
    const v = Number.isFinite(fromText) ? fromText : (Number.isFinite(fromVal) ? fromVal : NaN);
    return Number.isFinite(v) ? `N${v}` : "";
  };

  const sameNumberOrAction = faceToken(card) !== "" && faceToken(card) === faceToken(top);
  return sameColor || sameNumberOrAction;
}

// Exact CardFace-Mappings (lt. Doku): 0-9, Draw2=10, Skip=11, Reverse=12, Draw4=13, ChangeColor=14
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
  // Number cards 0-9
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

// color picker for Wild cards
function pickWildColor() {
  const c = prompt("Choose a color: Red, Green, Blue, Yellow", "Red");
  const norm = (c || "").trim().toLowerCase();
  if (["red","green","blue","yellow"].includes(norm)) {
    return { red:"Red", green:"Green", blue:"Blue", yellow:"Yellow" }[norm];
  }
  return "Red";
}

// helpter to refresh all players from server
async function refreshAllPlayers() {
  try {
    const id = window.__gameId;
    if (!id || !Array.isArray(window.__players)) return;

    const updated = [];
    for (const p of window.__players) {
      try {
        const url = `${BASE}/api/Game/GetCards/${id}?playerName=${encodeURIComponent(p.Player)}`;
        const res = await fetch(url);
        if (!res.ok) {
          console.warn("GetCards failed for", p.Player, res.status, res.statusText);
          updated.push(p);
          continue;
        }
        const pr = await res.json(); // PlayerResponse
        updated.push({
          Player: pr.Player || p.Player,
          Cards: pr.Cards || [],
          Score: typeof pr.Score === "number" ? pr.Score : (p.Score ?? 0)
        });
      } catch (e) {
        console.warn("GetCards error for", p.Player, e);
        updated.push(p);
      }
    }
    window.__players = updated;
    renderPlayers(window.__players);
  } catch (e) {
    console.error("Error refreshing players:", e);
  }
}

// Function to play a card
async function playCard(playerName, card, chosenWildColor) {
  try {
    const id = window.__gameId;
    if (!id) {
      showError("No active game found.");
      return;
    }

    const value = valueParam(card);       // ALWAYS numeric 0-14 

    const color = isWildCard(card)
      ? (card.Color || "Wild")
      : (card.Color || "Red");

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


    if (data && data.error) {
      console.warn("PlayCard logical error from server:", data.error);
      showError(data.error);
      return;
    }

    // only update top card if it actually changed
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
      // action was refused by server (no change)
      showError("Move did not change the board (server refused the action).");
      return;
    }

    // deternine active color after play
    if (isWildCard(card)) {
      // for Wild cards, use the chosen color
      window.__activeColor = wildColor;
    } else if (window.__topCard) {
      // otherwise, use the color of the new top card
      window.__activeColor = window.__topCard.Color || null;
    }

    
    if (Array.isArray(data.Players)) {
      // Returned full player list
      window.__players = data.Players;
    } else if (data.Player && Array.isArray(data.Cards) && Array.isArray(window.__players)) {
      // Returned partial update for one player
      const affected = window.__players.find(x => samePlayer(x.Player, data.Player));
      if (affected) {
        affected.Cards = data.Cards;
        if (typeof data.Score === "number") {
          affected.Score = data.Score;
        }
      }
      // Make sure to remove the played card from local state as well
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
        // No player data returned, just remove the played card from local state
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

    // Next Player
    const np = data.NextPlayer || data.Player || window.__nextPlayer;
    window.__nextPlayer = np;
    document.getElementById("nextPlayer").textContent = np;

    // For Draw2/Draw4 refresh all players from server to get accurate hands
    if (value === 10 || value === 13) {
      await refreshAllPlayers();
    } else {
      // Render players locally
      renderPlayers(window.__players);
    }

  } catch (err) {
    console.error("Error playing card:", err);
    showError("Could not play card. Try again.");
  }
}


// Functions to handle card clicks
async function onCardClick(playerName, card) {
  // DEBUG: log as the very first thing, so we see clicks even if blocked/invalid
  console.log("CLICK (raw):", { playerName, card, nextPlayer: window.__nextPlayer, topCard: window.__topCard });

  if (!samePlayer(playerName, window.__nextPlayer)) {
    showError("Not your turn.");
    return;
  }

  // Block playing if awaiting start penalty draw
  if (window.__awaitingStartPenalty && samePlayer(playerName, window.__startPenaltyFor)) {
    showError("You must draw to accept the starting penalty.");
    return;
  }

  if (!isPlayable(card, window.__topCard)) {
    showError("Invalid move.");
    return;
  }

  let wildColor = "";
  if (isWildCard(card)) {
    wildColor = pickWildColor();
  }

  await playCard(playerName, card, wildColor);
}



// Function to start the game

async function startGame(names) {
  try {
    // Backend API URL to start the game
    const url = "https://nowaunoweb.azurewebsites.net/api/Game/Start";

    // send POST request to start the game
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(names)
    });

    // check for HTTP errors
    if (!response.ok) {
      throw new Error(`Server error: ${response.statusText}`);
    }

    // Parse the response data
    const data = await response.json();
    console.log("Game started successfully:", data);

    // set global game state
    window.__gameId = data.Id;
    window.__players = data.Players;
    window.__topCard = data.TopCard;
    // set active color based on top card
    window.__activeColor = window.__topCard?.Color || null;
    // some response may not include NextPlayer, fallback to first player
    window.__nextPlayer = data.NextPlayer || data.Player || names[0];

    // hide the form and show the game board
    document.getElementById("playerForm").style.display = "none";
    document.getElementById("board").style.display = "block";

    // set next player display
    document.getElementById("nextPlayer").textContent = window.__nextPlayer;

    // render initial state
    renderTopCard(window.__topCard);
    renderPlayers(window.__players);

    //recognize starting penalty cards
    const topT = (window.__topCard?.Text || "").toString().toUpperCase().replace(/\s+/g, "");
    const isStartD2  = (topT === "D2" || topT === "DRAW2" || topT === "DRAWTWO" || topT === "+2");
    const isStartSKIP = (topT === "S" || topT === "SKIP");

    if (isStartD2 || isStartSKIP) {
      window.__awaitingStartPenalty = true;
      window.__startPenaltyFor = window.__nextPlayer; // player who must draw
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

// function to draw a card
async function drawCard() {
  try {
    // get the current game ID
    const id = window.__gameId;
    if (!id) {
      console.error("No game ID found!");
      showError("No active game found.");
      return;
    }

    const url = `https://nowaunoweb.azurewebsites.net/api/Game/DrawCard/${id}`; // helper URL
    console.log("Drawing card from:", url);

    // Backend API Call to draw a card
    const response = await fetch(url, { method: "PUT" });

    if (!response.ok) {
      throw new Error(`Server error: ${response.statusText}`);
    }

    // parse the response data
    const data = await response.json();

    console.log("Card drawn successfully:", data);

    // refresh next player display
    // in case of DrawCard, NextPlayer may not be provided, so we fallback to Player
    if (data.NextPlayer) {
      document.getElementById("nextPlayer").textContent = data.NextPlayer;
      window.__nextPlayer = data.NextPlayer;
    } else if (data.Player) {
      document.getElementById("nextPlayer").textContent = data.Player;
      window.__nextPlayer = data.Player;
    }

    // render full game state if provided
    if (data.Players && data.TopCard) {
      renderTopCard(data.TopCard);
      renderPlayers(data.Players);
      window.__players = data.Players;
      window.__topCard = data.TopCard;
      // set active color based on top card 
      window.__activeColor = window.__topCard?.Color || null;
      // if this was the start-penalty draw, clear the flag
      if (window.__awaitingStartPenalty) {
        window.__awaitingStartPenalty = false;
        window.__startPenaltyFor = "";
        showError(""); // remove notice
      }
      return;
    }

    // if only a single card and player is provided, update locally
    if (data.Player && data.Card && Array.isArray(window.__players)) {
      const p = window.__players.find(x => samePlayer(x.Player, data.Player));
      if (p) {
        p.Cards = p.Cards || [];
        p.Cards.push(data.Card);
      }
      renderPlayers(window.__players);
    }

    // if TopCard not provided, fetch it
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

    // if this was the start-penalty draw, clear the flag
    if (window.__awaitingStartPenalty) {
      window.__awaitingStartPenalty = false;
      window.__startPenaltyFor = "";
      showError(""); // remove notice
    }

  } catch (err) {
    console.error("Error drawing card:", err);
    showError("Could not draw card. Try again.");
  }
}


// Event Listener for Draw Button
document.getElementById("drawButton").addEventListener("click", drawCard);




