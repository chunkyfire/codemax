# Google-Anmeldung und sofortige Freischaltung

## Was sich ändert
- **Google-Anmeldung**: Auf der Anmeldeseite ein Knopf „Mit Google fortfahren“ über dem E-Mail-Formular. Nach der Google-Anmeldung landet man direkt auf der Arbeitsseite.
- **Keine Bestätigungs-E-Mail mehr**: Neue Konten sind sofort freigeschaltet. Nach „Registrieren“ ist man direkt angemeldet und auf der Arbeitsseite.
- Hinweis: Damit kann sich jeder mit beliebiger E-Mail-Adresse registrieren und sieht alle Fälle. Eine Beschränkung (z. B. nur Einladungen oder nur bestimmte Google-Konten) ist später möglich.

## Technische Details
- Google über die verwaltete Lovable-Cloud-Anmeldung einschalten (`configure_social_auth` mit `google`); Aufruf über `lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin })`. Ein Abschnitt „oder“ trennt Google und E-Mail.
- Auth-Konfiguration: `auto_confirm_email: true`, `disable_signup: false`, `external_anonymous_users_enabled: false`, `password_hibp_enabled` unverändert lassen (aktuellen Wert beibehalten).
- Nach OAuth-Rückkehr auf `/` greift die bestehende Anmeldesperre; die Anmeldeseite leitet angemeldete Nutzer weiter zu `/`.
- Prüfung: Registrierung im Browser mit Testkonto → direkt auf Arbeitsseite; Fallliste sichtbar. Nicht veröffentlichen.
