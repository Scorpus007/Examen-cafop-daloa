// Service worker — CAFOP Daloa, plateforme de composition
//
// Rôles :
//  1. rendre l'application installable (ordinateur, Android, iPhone) ;
//  2. garder en réserve la « coquille » de l'application (page, bibliothèques,
//     icônes) pour qu'elle s'ouvre vite, même avec une connexion très faible
//     ou coupée.
//
// Il ne touche JAMAIS aux appels vers Supabase (connexion, questions,
// réponses, résultats, images, copies déposées) : ceux-ci sortent toujours
// directement vers le réseau, pour qu'aucune donnée affichée ne soit périmée.
//
// Stratégies :
//  - la page elle-même : réseau d'abord (la dernière version déployée est
//    toujours celle utilisée), réserve seulement si l'appareil est hors-ligne ;
//  - les fichiers de l'application (bibliothèques, icônes) : réserve d'abord,
//    puis mise à jour discrète en arrière-plan.

const CACHE_NAME = "cafop-composition-v2";

const COQUILLE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./favicon-48.png",
  "./react.production.min.js",
  "./react-dom.production.min.js",
  "./babel.min.js",
  "./supabase.js",
  "./xlsx.full.min.js",
];

self.addEventListener("install", (event) => {
  // Un fichier qui ne se télécharge pas ne doit jamais empêcher l'installation
  // du service worker : chaque ajout est indépendant.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.all(COQUILLE.map((url) => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

function garder(requete, reponse) {
  if (reponse && reponse.ok) {
    const copie = reponse.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(requete, copie)).catch(() => {});
  }
  return reponse;
}

self.addEventListener("fetch", (event) => {
  const requete = event.request;
  if (requete.method !== "GET") return;

  const url = new URL(requete.url);
  // Supabase, polices Google, vidéos… : jamais interceptés.
  if (url.origin !== self.location.origin) return;

  // La page : réseau d'abord, réserve en secours.
  if (requete.mode === "navigate") {
    event.respondWith(
      fetch(requete)
        .then((reponse) => garder(requete, reponse))
        .catch(() =>
          caches
            .match(requete, { ignoreSearch: true })
            .then((enReserve) => enReserve || caches.match("./index.html"))
            .then((enReserve) => enReserve || Response.error())
        )
    );
    return;
  }

  // Les fichiers de l'application : réserve d'abord, mise à jour en arrière-plan.
  if (["script", "style", "image", "font", "manifest"].includes(requete.destination)) {
    event.respondWith(
      caches.match(requete).then((enReserve) => {
        const miseAJour = fetch(requete)
          .then((reponse) => garder(requete, reponse))
          .catch(() => null);
        if (enReserve) {
          event.waitUntil(miseAJour);
          return enReserve;
        }
        return miseAJour.then((reponse) => reponse || Response.error());
      })
    );
  }
});
