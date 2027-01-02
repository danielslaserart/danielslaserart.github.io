document.addEventListener("DOMContentLoaded", () => {
  // Zeitlich begrenzter Urlaubshinweis (Europe/Berlin, 15.–19.10.2026)
  const berlinDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
  const holidayKey = "dla-holiday-dismissed-2026";
  const header = document.querySelector(".site-header");
  const holidayPreview = new URLSearchParams(window.location.search).get("urlaub") === "vorschau";
  if (header && (holidayPreview || (berlinDay >= "2026-10-15" && berlinDay < "2026-10-20"))
      && (holidayPreview || sessionStorage.getItem(holidayKey) !== "yes")) {
    const notice = document.createElement("aside");
    notice.className = "holiday-notice";
    notice.setAttribute("aria-label", "Urlaubsinformation");
    notice.innerHTML = `<div class="holiday-notice-inner">
      <div class="holiday-notice-copy">
        <strong>🌴 Kurze Urlaubspause</strong>
        <p>Vom 15.10. bis einschließlich 19.10.2026 bin ich im Urlaub.
        Ab dem <strong>20.10.2026</strong> bin ich wieder für euch da und beantworte eure Anfragen.</p>
      </div>
      <button type="button" class="holiday-notice-close" aria-label="Urlaubshinweis schließen">×</button>
    </div>`;
    header.insertAdjacentElement("afterend", notice);
    notice.querySelector(".holiday-notice-close").addEventListener("click", () => {
      sessionStorage.setItem(holidayKey, "yes");
      notice.remove();
    });
  }

  // Menü
  const toggle = document.querySelector(".menu-toggle");
  const menu = document.querySelector(".menu");

  if (toggle && menu) {
    toggle.addEventListener("click", () => {
      const open = menu.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  // Karten klickbar
  document.querySelectorAll("[data-link]").forEach((card) => {
    const go = () => {
      const href = card.getAttribute("data-link");
      if (href) window.location.href = href;
    };

    card.addEventListener("click", go);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        go();
      }
    });
  });

  // Admin-Modus / Eigenbesuche ausschließen
  // Aufruf:
  //   ?dlart=hide  = Adminmodus an + eigene Besuche NICHT zählen
  //   ?dlart=show  = Adminmodus aus + wieder normal zählen
  const params = new URLSearchParams(window.location.search);

  if (params.get("dlart") === "hide") {
    localStorage.setItem("excludeVisitorCount", "true");
  }

  if (params.get("dlart") === "show") {
    localStorage.removeItem("excludeVisitorCount");
  }

  const exclude = localStorage.getItem("excludeVisitorCount") === "true";

  // GoatCounter nur für normale Besucher laden
  if (!exclude) {
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://gc.zgo.at/count.js";
    script.setAttribute(
      "data-goatcounter",
      "https://danielslaserart.goatcounter.com/count"
    );
    document.head.appendChild(script);
  }

  // Die private Statistik wird separat auf der Startseite geladen.
});
