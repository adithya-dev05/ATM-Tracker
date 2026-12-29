import { useEffect, useMemo, useState } from "react";
import {
  onAuthStateChanged,
  signOut,
} from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { Heart, LocateFixed, LogOut, MapPin, Navigation, Search } from "lucide-react";
import AuthScreen from "./components/AuthScreen";
import MapView from "./components/MapView";
import { auth, db, hasFirebaseConfig } from "./firebase/firebase";
import { fetchNearbyATMs, searchLocation } from "./services/atmService";

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [locationInput, setLocationInput] = useState("");
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [radius, setRadius] = useState("3000");
  const [atmSearch, setAtmSearch] = useState("");
  const [atms, setAtms] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [history, setHistory] = useState([]);
  const [status, setStatus] = useState("Enter a location or use your current GPS location.");
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [loadingAtms, setLoadingAtms] = useState(false);
  const [focusAtmId, setFocusAtmId] = useState(null);
  const [map, setMap] = useState(null);
  const [showFavorites, setShowFavorites] = useState(false);

  useEffect(() => {
    if (!hasFirebaseConfig || !auth) {
      setAuthLoading(false);
      return undefined;
    }
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user || !db) {
      setFavorites([]);
      setHistory([]);
      return;
    }
    let active = true;
    async function loadUserData() {
      try {
        const [favoriteSnapshot, historySnapshot] = await Promise.all([
          getDocs(collection(db, "users", user.uid, "favorites")),
          getDocs(collection(db, "users", user.uid, "searchHistory")),
        ]);
        if (!active) return;
        setFavorites(favoriteSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
        setHistory(
          historySnapshot.docs
            .map((item) => ({ id: item.id, ...item.data() }))
            .sort((a, b) => (b.searchedAt?.seconds || 0) - (a.searchedAt?.seconds || 0))
            .slice(0, 8)
        );
      } catch (error) {
        console.error("Unable to load Firebase user data:", error);
        setStatus("Signed in, but unable to load saved data. Check your Firestore rules.");
      }
    }
    loadUserData();
    return () => { active = false; };
  }, [user]);

  const visibleAtms = useMemo(() => {
    const source = showFavorites ? favorites : atms;
    const search = atmSearch.trim().toLowerCase();
    return source.filter((atm) =>
      (atm.name || "").toLowerCase().includes(search) ||
      (atm.bank || "").toLowerCase().includes(search)
    );
  }, [atms, favorites, atmSearch, showFavorites]);

  async function saveSearch(location) {
    if (!user || !db) return;
    try {
      await addDoc(collection(db, "users", user.uid, "searchHistory"), {
        location: location.name,
        latitude: location.lat,
        longitude: location.lon,
        searchedAt: serverTimestamp(),
      });
      const snapshot = await getDocs(collection(db, "users", user.uid, "searchHistory"));
      setHistory(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => (b.searchedAt?.seconds || 0) - (a.searchedAt?.seconds || 0))
        .slice(0, 8));
    } catch (error) {
      console.error("Search history save failed:", error);
    }
  }

  async function chooseLocation(location) {
    setSelectedLocation(location);
    setLocationInput(location.name);
    setShowFavorites(false);
    setStatus(`Selected location: ${location.name}`);
    await saveSearch(location);
    await findAtms(location);
  }

  async function handleLocationSearch(event) {
    event.preventDefault();
    const query = locationInput.trim();
    if (!query) {
      setStatus("Please enter a location.");
      return;
    }
    setLoadingLocation(true);
    setStatus("Searching location...");
    try {
      const location = await searchLocation(query);
      await chooseLocation(location);
    } catch (error) {
      setStatus(error.message || "Unable to search location.");
    } finally {
      setLoadingLocation(false);
    }
  }

  function handleCurrentLocation() {
    if (!navigator.geolocation) {
      setStatus("GPS is not supported by this browser.");
      return;
    }
    setLoadingLocation(true);
    setStatus("Getting your current location...");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          await chooseLocation({
            lat: coords.latitude,
            lon: coords.longitude,
            name: "Your Current Location",
          });
        } finally {
          setLoadingLocation(false);
        }
      },
      (error) => {
        setLoadingLocation(false);
        setStatus(error.code === 1 ? "Location permission denied." : "Unable to get your location. Try again.");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function findAtms(location = selectedLocation) {
    if (!location) {
      setStatus("Please select a location first.");
      return;
    }
    setLoadingAtms(true);
    setShowFavorites(false);
    setStatus("Searching nearby ATMs...");
    try {
      const results = await fetchNearbyATMs(location, Number(radius));
      setAtms(results);
      setFocusAtmId(null);
      setStatus(results.length
        ? `${results.length} ATMs found within ${Number(radius) / 1000} KM.`
        : "No ATMs found. Try a larger search radius.");
    } catch (error) {
      console.error(error);
      setAtms([]);
      setStatus(error.message || "Unable to load ATMs. Please try again.");
    } finally {
      setLoadingAtms(false);
    }
  }

  async function toggleFavorite(atm) {
    if (!user || !db) {
      setStatus("Please log in to save favorites.");
      return;
    }
    const isSaved = favorites.some((item) => item.id === atm.id);
    try {
      const favoriteRef = doc(db, "users", user.uid, "favorites", atm.id);
      if (isSaved) {
        await deleteDoc(favoriteRef);
        setFavorites((current) => current.filter((item) => item.id !== atm.id));
      } else {
        const savedAtm = {
          name: atm.name,
          bank: atm.bank,
          latitude: atm.lat ?? atm.latitude,
          longitude: atm.lon ?? atm.longitude,
          lat: atm.lat ?? atm.latitude,
          lon: atm.lon ?? atm.longitude,
          distance: atm.distance ?? 0,
          address: atm.address || "Address unavailable",
          savedAt: serverTimestamp(),
        };
        await setDoc(favoriteRef, savedAtm);
        setFavorites((current) => [...current, { id: atm.id, ...savedAtm }]);
      }
    } catch (error) {
      console.error("Favorite update failed:", error);
      setStatus("Unable to update favorite. Check your Firestore rules and try again.");
    }
  }

  function focusAtm(atm) {
    setShowFavorites(false);
    setFocusAtmId(atm.id);
  }

  async function logout() {
    if (auth) await signOut(auth);
  }

  if (!hasFirebaseConfig) {
    return (
      <main className="setup-page">
        <section className="setup-card">
          <div className="auth-logo">🏧</div>
          <h1>Connect your Firebase project</h1>
          <p>This React website is ready. Add your Firebase Web App settings before using account login, favorites, and search history.</p>
          <ol>
            <li>Copy <code>.env.example</code> and rename the copy to <code>.env</code>.</li>
            <li>Replace each value with the configuration from Firebase Console → Project settings → Your apps.</li>
            <li>Enable Email/Password in Authentication and create a Firestore database.</li>
            <li>Restart the development server using <code>npm run dev</code>.</li>
          </ol>
          <p className="setup-note">ATM lookup uses OpenStreetMap and Overpass; Firebase stores your account data, favorites, and search history.</p>
        </section>
      </main>
    );
  }

  if (authLoading) return <div className="loading-screen">Loading ATM Finder...</div>;
  if (!user) return <AuthScreen />;

  return (
    <>
      <header className="app-header">
        <div>
          <h1>🏧 ATM Finder</h1>
          <p>Find ATMs anywhere, anytime</p>
        </div>
        <div className="header-user">
          <span>{user.displayName || user.email}</span>
          <button className="logout-button" onClick={logout} title="Sign out"><LogOut size={16} /> Sign out</button>
        </div>
      </header>

      <main className="container">
        <aside className="sidebar">
          <h2>Find ATMs</h2>

          <form onSubmit={handleLocationSearch}>
            <label htmlFor="locationInput">Enter Location</label>
            <div className="search-input-wrap">
              <input
                id="locationInput"
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
                placeholder="Enter city, area or address"
              />
              <button className="icon-search" type="submit" disabled={loadingLocation} aria-label="Search location"><Search size={18} /></button>
            </div>
            <button type="submit" disabled={loadingLocation}>
              {loadingLocation ? "Searching..." : "🔍 Search Location"}
            </button>
          </form>

          <button id="currentLocationBtn" onClick={handleCurrentLocation} disabled={loadingLocation}>
            <LocateFixed size={16} /> {loadingLocation ? "Getting location..." : "📍 Use My Current Location"}
          </button>

          <label htmlFor="radiusSelect">Search Radius</label>
          <select id="radiusSelect" value={radius} onChange={(event) => {
            setRadius(event.target.value);
            if (selectedLocation) setTimeout(() => findAtms(selectedLocation), 0);
          }}>
            <option value="1000">1 KM</option>
            <option value="3000">3 KM</option>
            <option value="5000">5 KM</option>
            <option value="10000">10 KM</option>
          </select>

          <button id="findAtmBtn" onClick={() => findAtms()} disabled={loadingAtms}>
            {loadingAtms ? "Finding ATMs..." : "🏧 Find ATMs Here"}
          </button>

          <div className="status" role="status">{status}</div>

          <hr />
          <div className="saved-tabs">
            <button className={!showFavorites ? "selected" : ""} onClick={() => setShowFavorites(false)}>Nearby ATMs</button>
            <button className={showFavorites ? "selected" : ""} onClick={() => setShowFavorites(true)}><Heart size={14} /> Favorites ({favorites.length})</button>
          </div>

          <label htmlFor="atmSearch">Filter ATM Results</label>
          <input id="atmSearch" value={atmSearch} onChange={(event) => setAtmSearch(event.target.value)} placeholder="Search ATM or bank..." />

          <div className="results-header">
            <h3>{showFavorites ? "Saved ATMs" : "Nearby ATMs"}</h3>
            <span id="atmCount">{visibleAtms.length} found</span>
          </div>

          <div id="atmList">
            {visibleAtms.length === 0 ? (
              <p>{showFavorites ? "No favorite ATMs saved yet." : atms.length ? "No matching ATMs found." : "ATM results will appear here."}</p>
            ) : visibleAtms.map((atm) => {
              const lat = atm.lat ?? atm.latitude;
              const lon = atm.lon ?? atm.longitude;
              const saved = favorites.some((item) => item.id === atm.id);
              return (
                <article className="atm-card" key={atm.id}>
                  <h4>🏧 {atm.name || "ATM"}</h4>
                  <p>Bank: {atm.bank || "Unknown Bank"}</p>
                  <p>📍 {Number(atm.distance || 0).toFixed(2)} km away</p>
                  <p>{atm.address || "Address unavailable"}</p>
                  <div className="atm-actions">
                    <button onClick={() => focusAtm(atm)}>View on Map</button>
                    <button className="direction-button" onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`, "_blank", "noopener,noreferrer")}><Navigation size={13} /> Directions</button>
                    <button className="favorite-button" onClick={() => toggleFavorite(atm)}><Heart size={13} fill={saved ? "currentColor" : "none"} /> {saved ? "Saved" : "Favorite"}</button>
                  </div>
                </article>
              );
            })}
          </div>

          {history.length > 0 && (
            <section className="history-section">
              <h3>Recent searches</h3>
              {history.slice(0, 5).map((item) => (
                <button className="history-item" key={item.id} onClick={() => chooseLocation({
                  lat: item.latitude, lon: item.longitude, name: item.location,
                })}>
                  <MapPin size={13} /> <span>{item.location}</span>
                </button>
              ))}
            </section>
          )}
        </aside>

        <section className="map-container">
          <MapView
            selectedLocation={selectedLocation}
            atms={atms}
            onMapReady={setMap}
            focusAtmId={focusAtmId}
          />
        </section>
      </main>

      <footer>
        <p>ATM Finder | Leaflet Maps | OpenStreetMap contributors</p>
      </footer>
    </>
  );
}
