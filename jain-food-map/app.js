(function () {
  var DEFAULT_CENTER = [40.7128, -74.006];
  var DEFAULT_ZOOM = 11;
  var STATUS_LABELS = {
    verified: "Verified",
    needs_review: "Needs review",
    new: "New listing"
  };
  var ACTION_LABELS = {
    added: "Added",
    verified: "Verified",
    needs_review: "Needs review"
  };

  var state = {
    user: null,
    restaurants: [],
    activity: [],
    stats: {
      spots: 0,
      contributors: 0,
      verified: 0,
      needsReview: 0
    },
    authMode: "login",
    searchQuery: "",
    activeFilter: "All",
    selectedRestaurantId: null,
    markers: new Map()
  };

  var map = L.map("map", {
    zoomControl: false
  }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);

  L.control.zoom({ position: "bottomright" }).addTo(map);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(map);

  var authTabs = document.getElementById("authTabs");
  var authForm = document.getElementById("authForm");
  var displayNameField = document.getElementById("displayNameField");
  var displayNameInput = document.getElementById("displayNameInput");
  var emailInput = document.getElementById("emailInput");
  var passwordInput = document.getElementById("passwordInput");
  var authSubmitButton = document.getElementById("authSubmitButton");
  var authHelper = document.getElementById("authHelper");
  var signedInCard = document.getElementById("signedInCard");
  var authSummary = document.getElementById("authSummary");

  var form = document.getElementById("restaurantForm");
  var nameInput = document.getElementById("nameInput");
  var addressInput = document.getElementById("addressInput");
  var dishesInput = document.getElementById("dishesInput");
  var notesInput = document.getElementById("notesInput");
  var latInput = document.getElementById("latInput");
  var lngInput = document.getElementById("lngInput");
  var contributionGate = document.getElementById("contributionGate");
  var restaurantSubmitButton = document.getElementById("restaurantSubmitButton");
  var resetButton = document.getElementById("resetButton");

  var verificationForm = document.getElementById("verificationForm");
  var verificationModes = document.getElementById("verificationModes");
  var verificationNoteInput = document.getElementById("verificationNoteInput");
  var verificationSubmitButton = document.getElementById("verificationSubmitButton");
  var selectedRestaurantState = document.getElementById("selectedRestaurantState");

  var restaurantList = document.getElementById("restaurantList");
  var restaurantCount = document.getElementById("restaurantCount");
  var activityList = document.getElementById("activityList");
  var filterPills = document.getElementById("filterPills");
  var searchInput = document.getElementById("searchInput");
  var statusMessage = document.getElementById("statusMessage");
  var locateButton = document.getElementById("locateButton");
  var showAllButton = document.getElementById("showAllButton");
  var refreshButton = document.getElementById("refreshButton");
  var activityRefreshButton = document.getElementById("activityRefreshButton");

  var spotsCount = document.getElementById("spotsCount");
  var contributorsCount = document.getElementById("contributorsCount");
  var verifiedCount = document.getElementById("verifiedCount");
  var reviewCount = document.getElementById("reviewCount");

  var restaurantCardTemplate = document.getElementById("restaurantCardTemplate");
  var activityItemTemplate = document.getElementById("activityItemTemplate");

  authTabs.addEventListener("click", function (event) {
    var target = event.target;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    state.authMode = target.dataset.authMode || "login";
    renderAuth();
  });

  authForm.addEventListener("submit", function (event) {
    event.preventDefault();
    handleAuthSubmit();
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    handleRestaurantSubmit();
  });

  verificationForm.addEventListener("submit", function (event) {
    event.preventDefault();
    handleVerificationSubmit();
  });

  resetButton.addEventListener("click", function () {
    form.reset();
    setStatus("Form cleared. Click the map to prefill a new location.");
  });

  searchInput.addEventListener("input", function (event) {
    state.searchQuery = event.target.value.trim().toLowerCase();
    renderRestaurants();
    renderMarkers();
  });

  filterPills.addEventListener("click", function (event) {
    var target = event.target;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    state.activeFilter = target.dataset.filter || "All";
    Array.from(filterPills.querySelectorAll(".pill")).forEach(function (pill) {
      pill.classList.toggle("is-active", pill === target);
    });
    renderRestaurants();
    renderMarkers();
  });

  restaurantList.addEventListener("click", function (event) {
    var target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    var actionButton = target.closest("[data-intent]");
    var card = target.closest(".restaurant-card");
    var id = actionButton ? actionButton.getAttribute("data-id") : card ? card.getAttribute("data-id") : null;

    if (!id) {
      return;
    }

    if (actionButton) {
      var intent = actionButton.getAttribute("data-intent");
      if (intent === "focus") {
        selectRestaurant(id, false);
        focusRestaurant(id);
        return;
      }

      if (intent === "verified" || intent === "needs_review") {
        selectRestaurant(id, true);
        setVerificationMode(intent);
        verificationNoteInput.focus();
        return;
      }
    }

    selectRestaurant(id, false);
  });

  activityList.addEventListener("click", function (event) {
    var target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    var item = target.closest(".activity-item");
    if (!item) {
      return;
    }

    var id = item.getAttribute("data-id");
    if (!id) {
      return;
    }

    selectRestaurant(id, true);
  });

  locateButton.addEventListener("click", function () {
    if (!navigator.geolocation) {
      setStatus("Geolocation is not available in this browser.");
      return;
    }

    setStatus("Finding your location...");
    navigator.geolocation.getCurrentPosition(
      function (position) {
        var lat = position.coords.latitude;
        var lng = position.coords.longitude;
        map.flyTo([lat, lng], 14, { duration: 1.1 });
        setCoordinates(lat, lng);
        setStatus("Map centered on your location. You can add or review nearby Jain-friendly spots.");
      },
      function () {
        setStatus("Location access was denied or unavailable. You can still browse or click the map manually.");
      },
      {
        enableHighAccuracy: true,
        timeout: 10000
      }
    );
  });

  showAllButton.addEventListener("click", function () {
    fitMapToVisibleRestaurants();
  });

  refreshButton.addEventListener("click", function () {
    bootstrap(true);
  });

  activityRefreshButton.addEventListener("click", function () {
    bootstrap(true);
  });

  verificationModes.addEventListener("change", function () {
    renderVerificationPanel();
  });

  map.on("click", function (event) {
    setCoordinates(event.latlng.lat, event.latlng.lng);
    setStatus("Coordinates updated from the map. You can use them for a new community submission.");
  });

  bootstrap(false);

  async function bootstrap(preserveSelection) {
    try {
      var payload = await apiFetch("/api/bootstrap");
      state.user = payload.user;
      state.restaurants = payload.restaurants;
      state.activity = payload.activity;
      state.stats = payload.stats;

      if (!preserveSelection || !findRestaurantById(state.selectedRestaurantId)) {
        state.selectedRestaurantId = state.restaurants.length ? state.restaurants[0].id : null;
      }

      renderAll();
      if (state.restaurants.length) {
        fitMapToVisibleRestaurants();
      }
    } catch (error) {
      setStatus(error.message || "Could not load community data. Start the server with node server.js.");
    }
  }

  function renderAll() {
    renderMetrics();
    renderAuth();
    renderContributionPanel();
    renderVerificationPanel();
    renderRestaurants();
    renderActivity();
    renderMarkers();
  }

  function renderMetrics() {
    spotsCount.textContent = String(state.stats.spots || 0);
    contributorsCount.textContent = String(state.stats.contributors || 0);
    verifiedCount.textContent = String(state.stats.verified || 0);
    reviewCount.textContent = String(state.stats.needsReview || 0);

    if (state.user) {
      authSummary.textContent =
        "Signed in as " +
        state.user.displayName +
        ". You can add new places and keep community listings updated when menus change.";
      return;
    }

    authSummary.textContent =
      "Visitors can browse the map. Create an account to contribute new spots and help verify existing data.";
  }

  function renderAuth() {
    Array.from(authTabs.querySelectorAll(".pill")).forEach(function (pill) {
      pill.classList.toggle("is-active", pill.dataset.authMode === state.authMode);
    });

    if (state.user) {
      authForm.classList.add("is-hidden");
      authTabs.classList.add("is-hidden");
      displayNameField.classList.add("is-hidden");
      signedInCard.classList.remove("is-hidden");
      signedInCard.innerHTML =
        "<div class='signed-in-name'>" +
        escapeHtml(state.user.displayName) +
        "</div>" +
        "<p class='signed-in-email'>" +
        escapeHtml(state.user.email) +
        "</p>" +
        "<button id='logoutButton' class='button button-ghost' type='button'>Log out</button>";
      authHelper.textContent =
        "You are ready to contribute. Select a listing to verify it, or add a new restaurant below.";

      var logoutButton = document.getElementById("logoutButton");
      logoutButton.addEventListener("click", handleLogout);
      return;
    }

    authForm.classList.remove("is-hidden");
    authTabs.classList.remove("is-hidden");
    signedInCard.classList.add("is-hidden");
    displayNameField.classList.toggle("is-hidden", state.authMode !== "register");
    authSubmitButton.textContent = state.authMode === "register" ? "Create account" : "Log in";
    passwordInput.setAttribute(
      "autocomplete",
      state.authMode === "register" ? "new-password" : "current-password"
    );
    authHelper.textContent =
      state.authMode === "register"
        ? "Create a community account so your additions and verification updates are tracked."
        : "Log in to add new restaurants or confirm that a menu is still Jain-friendly.";
  }

  function renderContributionPanel() {
    var unlocked = Boolean(state.user);
    var formFields = form.querySelectorAll("input, textarea, button");

    contributionGate.textContent = unlocked
      ? "Signed in as " +
        state.user.displayName +
        ". Your new place will be visible to everyone using this server."
      : "Sign in to contribute new restaurants. Browsing the map is open to everyone.";

    formFields.forEach(function (field) {
      if (field === resetButton) {
        field.disabled = false;
        return;
      }

      if (field === latInput || field === lngInput) {
        field.disabled = false;
        return;
      }

      field.disabled = !unlocked;
    });

    restaurantSubmitButton.disabled = !unlocked;
  }

  function renderVerificationPanel() {
    var restaurant = findRestaurantById(state.selectedRestaurantId);
    var canSubmit = Boolean(state.user && restaurant);

    if (!restaurant) {
      selectedRestaurantState.innerHTML =
        "<div class='empty-state'>Select a restaurant from the map or list to verify it for the community.</div>";
    } else {
      var lastVerifiedText = restaurant.lastVerifiedAt
        ? "Last verified " +
          formatDate(restaurant.lastVerifiedAt) +
          " by " +
          escapeHtml(restaurant.lastVerifiedByName || "a community member")
        : "This listing has not been verified yet.";

      selectedRestaurantState.innerHTML =
        "<h3 class='selected-title'>" +
        escapeHtml(restaurant.name) +
        "</h3>" +
        "<div class='selected-status'><span class='status-badge' data-status='" +
        restaurant.status +
        "'>" +
        STATUS_LABELS[restaurant.status] +
        "</span></div>" +
        "<p class='selected-subtext'>" +
        escapeHtml(restaurant.address) +
        "</p>" +
        "<p class='selected-subtext'>" +
        escapeHtml(lastVerifiedText) +
        "</p>";
    }

    verificationSubmitButton.disabled = !canSubmit;
    verificationNoteInput.disabled = !canSubmit;
    Array.from(verificationModes.querySelectorAll("input")).forEach(function (input) {
      input.disabled = !canSubmit;
    });

    if (!state.user) {
      verificationNoteInput.placeholder = "Log in to submit a verification update.";
      return;
    }

    var selectedAction = getSelectedVerificationAction();
    verificationNoteInput.placeholder =
      selectedAction === "needs_review"
        ? "Explain what changed, for example a missing Jain option or a different recipe."
        : "Share what you confirmed, for example which dish still works and what request you made.";
  }

  function renderRestaurants() {
    var visibleRestaurants = getVisibleRestaurants();
    restaurantList.innerHTML = "";
    restaurantCount.textContent =
      visibleRestaurants.length +
      " " +
      (visibleRestaurants.length === 1 ? "restaurant" : "restaurants") +
      " shown";

    if (!visibleRestaurants.length) {
      restaurantList.innerHTML =
        "<div class='empty-state'>No listings match this search and filter combination yet.</div>";
      return;
    }

    visibleRestaurants.forEach(function (restaurant) {
      var fragment = restaurantCardTemplate.content.cloneNode(true);
      var card = fragment.querySelector(".restaurant-card");
      var badge = fragment.querySelector(".status-badge");
      var title = fragment.querySelector(".restaurant-title");
      var address = fragment.querySelector(".restaurant-address");
      var meta = fragment.querySelector(".restaurant-meta");
      var notes = fragment.querySelector(".restaurant-notes");
      var verificationSummary = fragment.querySelector(".verification-summary");
      var dishList = fragment.querySelector(".dish-list");
      var tagRow = fragment.querySelector(".tag-row");

      card.dataset.id = restaurant.id;
      if (restaurant.id === state.selectedRestaurantId) {
        card.classList.add("is-selected");
      }

      badge.dataset.status = restaurant.status;
      badge.textContent = STATUS_LABELS[restaurant.status];
      title.textContent = restaurant.name;
      address.textContent = restaurant.address;
      meta.textContent =
        "Added by " +
        restaurant.createdByName +
        " on " +
        formatDate(restaurant.createdAt) +
        ". " +
        restaurant.verifyCount +
        " verification updates and " +
        restaurant.needsReviewCount +
        " change reports.";
      notes.textContent = restaurant.notes || "No extra ordering notes yet.";

      verificationSummary.textContent = restaurant.lastVerifiedAt
        ? "Last verified " +
          formatDate(restaurant.lastVerifiedAt) +
          " by " +
          restaurant.lastVerifiedByName +
          "."
        : "Waiting for the first community verification.";

      restaurant.dishOptions.forEach(function (dish) {
        var dishCard = document.createElement("div");
        dishCard.className = "dish-card";
        dishCard.innerHTML =
          "<div class='dish-name'>" +
          escapeHtml(dish.name) +
          "</div>" +
          (dish.note ? "<div class='dish-note'>" + escapeHtml(dish.note) + "</div>" : "");
        dishList.appendChild(dishCard);
      });

      restaurant.tags.forEach(function (tag) {
        var chip = document.createElement("span");
        chip.className = "tag-chip";
        chip.textContent = tag;
        tagRow.appendChild(chip);
      });

      Array.from(fragment.querySelectorAll("[data-intent]")).forEach(function (button) {
        button.setAttribute("data-id", restaurant.id);
      });

      restaurantList.appendChild(fragment);
    });
  }

  function renderActivity() {
    activityList.innerHTML = "";

    if (!state.activity.length) {
      activityList.innerHTML =
        "<div class='empty-state'>No community updates yet. Be the first person to add or verify a listing.</div>";
      return;
    }

    state.activity.forEach(function (item) {
      var fragment = activityItemTemplate.content.cloneNode(true);
      var root = fragment.querySelector(".activity-item");
      var badge = fragment.querySelector(".activity-badge");
      var time = fragment.querySelector(".activity-time");
      var restaurant = fragment.querySelector(".activity-restaurant");
      var meta = fragment.querySelector(".activity-meta");
      var note = fragment.querySelector(".activity-note");

      root.dataset.id = item.restaurantId;
      badge.dataset.action = item.action;
      badge.textContent = ACTION_LABELS[item.action];
      time.textContent = formatDate(item.createdAt);
      restaurant.textContent = item.restaurantName;
      meta.textContent = item.userName + " updated this listing.";
      note.textContent = item.note || "No extra note added.";

      activityList.appendChild(fragment);
    });
  }

  function renderMarkers() {
    var visibleRestaurants = getVisibleRestaurants();
    var visibleIds = new Set(
      visibleRestaurants.map(function (restaurant) {
        return restaurant.id;
      })
    );

    state.markers.forEach(function (marker, id) {
      if (!visibleIds.has(id)) {
        map.removeLayer(marker);
        state.markers.delete(id);
      }
    });

    visibleRestaurants.forEach(function (restaurant) {
      var marker = state.markers.get(restaurant.id);
      var style = getMarkerStyle(restaurant);

      if (!marker) {
        marker = L.circleMarker([restaurant.latitude, restaurant.longitude], style)
          .addTo(map)
          .bindPopup(getPopupContent(restaurant))
          .on("click", function () {
            selectRestaurant(restaurant.id, false);
          });
        state.markers.set(restaurant.id, marker);
        return;
      }

      marker.setLatLng([restaurant.latitude, restaurant.longitude]);
      marker.setStyle(style);
      marker.setPopupContent(getPopupContent(restaurant));
    });
  }

  function getMarkerStyle(restaurant) {
    var colors = {
      verified: "#40624b",
      needs_review: "#b45328",
      new: "#c9973d"
    };
    var isSelected = restaurant.id === state.selectedRestaurantId;

    return {
      radius: isSelected ? 10 : 8,
      fillColor: colors[restaurant.status],
      color: "#fffaf5",
      weight: isSelected ? 3 : 2,
      opacity: 1,
      fillOpacity: 0.95
    };
  }

  function getPopupContent(restaurant) {
    var tags = restaurant.tags
      .map(function (tag) {
        return "<span class='tag-chip'>" + escapeHtml(tag) + "</span>";
      })
      .join("");
    var dishes = restaurant.dishOptions
      .map(function (dish) {
        return escapeHtml(dish.name) + (dish.note ? " - " + escapeHtml(dish.note) : "");
      })
      .join("<br />");

    return (
      "<div>" +
      "<div class='popup-title'>" +
      escapeHtml(restaurant.name) +
      "</div>" +
      "<p class='popup-copy'>" +
      escapeHtml(restaurant.address) +
      "</p>" +
      "<p class='popup-copy'><strong>Status:</strong> " +
      STATUS_LABELS[restaurant.status] +
      "</p>" +
      "<p class='popup-copy'><strong>Dish options:</strong><br />" +
      dishes +
      "</p>" +
      "<p class='popup-copy'><strong>Notes:</strong> " +
      escapeHtml(restaurant.notes || "No extra ordering notes yet.") +
      "</p>" +
      "<div class='tag-row'>" +
      tags +
      "</div>" +
      "</div>"
    );
  }

  async function handleAuthSubmit() {
    try {
      var payload = {
        email: emailInput.value.trim(),
        password: passwordInput.value
      };

      if (state.authMode === "register") {
        payload.displayName = displayNameInput.value.trim();
      }

      var endpoint = state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(payload)
      });

      authForm.reset();
      setStatus(
        state.authMode === "register"
          ? "Account created. You can now contribute to the shared map."
          : "Logged in. You can now add places and verify listings."
      );
      await bootstrap(true);
    } catch (error) {
      setStatus(error.message || "Authentication failed.");
    }
  }

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout", {
        method: "POST"
      });

      setStatus("Logged out. Browsing is still available, but contributions now require sign-in.");
      await bootstrap(true);
    } catch (error) {
      setStatus(error.message || "Could not log out.");
    }
  }

  async function handleRestaurantSubmit() {
    if (!state.user) {
      setStatus("Please log in before adding a community listing.");
      return;
    }

    try {
      var payload = {
        name: nameInput.value.trim(),
        address: addressInput.value.trim(),
        notes: notesInput.value.trim(),
        latitude: Number(latInput.value),
        longitude: Number(lngInput.value),
        tags: getSelectedTags(),
        dishOptions: parseDishOptions(dishesInput.value)
      };

      var response = await apiFetch("/api/restaurants", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      form.reset();
      state.selectedRestaurantId = response.restaurant.id;
      setStatus("Added " + response.restaurant.name + " to the community map.");
      await bootstrap(true);
      focusRestaurant(response.restaurant.id);
    } catch (error) {
      setStatus(error.message || "Could not save the restaurant.");
    }
  }

  async function handleVerificationSubmit() {
    var restaurant = findRestaurantById(state.selectedRestaurantId);
    if (!state.user) {
      setStatus("Please log in before verifying a listing.");
      return;
    }

    if (!restaurant) {
      setStatus("Select a restaurant first.");
      return;
    }

    try {
      var action = getSelectedVerificationAction();
      var note = verificationNoteInput.value.trim();

      await apiFetch("/api/restaurants/" + encodeURIComponent(restaurant.id) + "/verify", {
        method: "POST",
        body: JSON.stringify({
          action: action,
          note: note
        })
      });

      verificationNoteInput.value = "";
      setStatus(
        action === "verified"
          ? "Thanks for verifying " + restaurant.name + "."
          : "Thanks for flagging " + restaurant.name + " for review."
      );
      await bootstrap(true);
      focusRestaurant(restaurant.id);
    } catch (error) {
      setStatus(error.message || "Could not save your verification update.");
    }
  }

  function getVisibleRestaurants() {
    return state.restaurants.filter(function (restaurant) {
      if (!matchesFilter(restaurant)) {
        return false;
      }

      if (!state.searchQuery) {
        return true;
      }

      var haystack = [
        restaurant.name,
        restaurant.address,
        restaurant.notes,
        restaurant.tags.join(" "),
        restaurant.dishOptions
          .map(function (dish) {
            return dish.name + " " + (dish.note || "");
          })
          .join(" ")
      ]
        .join(" ")
        .toLowerCase();

      return haystack.indexOf(state.searchQuery) !== -1;
    });
  }

  function matchesFilter(restaurant) {
    if (state.activeFilter === "All") {
      return true;
    }

    if (state.activeFilter === "Verified") {
      return restaurant.status === "verified";
    }

    if (state.activeFilter === "Needs Review") {
      return restaurant.status === "needs_review";
    }

    return restaurant.tags.indexOf(state.activeFilter) !== -1;
  }

  function findRestaurantById(id) {
    return state.restaurants.find(function (restaurant) {
      return restaurant.id === id;
    });
  }

  function selectRestaurant(id, scrollToVerification) {
    if (!findRestaurantById(id)) {
      return;
    }

    state.selectedRestaurantId = id;
    renderRestaurants();
    renderVerificationPanel();
    renderMarkers();
    if (scrollToVerification) {
      selectedRestaurantState.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });
    }
  }

  function focusRestaurant(id) {
    var restaurant = findRestaurantById(id);
    var marker = state.markers.get(id);
    if (!restaurant) {
      return;
    }

    map.flyTo([restaurant.latitude, restaurant.longitude], 14, { duration: 1.1 });
    if (marker) {
      marker.openPopup();
    }
  }

  function fitMapToVisibleRestaurants() {
    var visibleRestaurants = getVisibleRestaurants();
    if (!visibleRestaurants.length) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      return;
    }

    var bounds = L.latLngBounds(
      visibleRestaurants.map(function (restaurant) {
        return [restaurant.latitude, restaurant.longitude];
      })
    );
    map.fitBounds(bounds.pad(0.18));
  }

  function setCoordinates(lat, lng) {
    latInput.value = lat.toFixed(6);
    lngInput.value = lng.toFixed(6);
  }

  function getSelectedTags() {
    return Array.from(form.querySelectorAll("input[name='tags']:checked")).map(function (input) {
      return input.value;
    });
  }

  function parseDishOptions(value) {
    return value
      .split(/\n+/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean)
      .map(function (line) {
        var parts = line.split("|");
        return {
          name: parts[0].trim(),
          note: (parts[1] || "").trim()
        };
      });
  }

  function getSelectedVerificationAction() {
    var selected = verificationForm.querySelector("input[name='verificationAction']:checked");
    return selected ? selected.value : "verified";
  }

  function setVerificationMode(mode) {
    var input = verificationForm.querySelector("input[name='verificationAction'][value='" + mode + "']");
    if (input) {
      input.checked = true;
    }
    renderVerificationPanel();
  }

  async function apiFetch(url, options) {
    var response = await fetch(url, {
      method: options && options.method ? options.method : "GET",
      headers: {
        "Content-Type": "application/json"
      },
      credentials: "same-origin",
      body: options && options.body ? options.body : undefined
    });

    var payload = null;
    try {
      payload = await response.json();
    } catch (_error) {
      payload = null;
    }

    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : "Request failed.");
    }

    return payload;
  }

  function formatDate(value) {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    }).format(new Date(value));
  }

  function setStatus(message) {
    statusMessage.textContent = message;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
})();
