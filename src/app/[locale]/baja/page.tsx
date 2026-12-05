import Link from "next/link";
import type { Metadata } from "next";
import { Check } from "lucide-react";
import { Shell } from "@/components/site/Shell";
import { darseDeBaja } from "@/actions/resenas";
import { TOKEN_PRUEBA } from "@/lib/resenas";
import { buscarEnvio } from "@/lib/resenas-db";
import { SITE } from "@/lib/site";

// Baja del correo de opinión (el enlace de la letra pequeña). Enlace personal: fuera de los buscadores.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export const dynamic = "force-dynamic";

const TX = {
  es: {
    title: "¿Dejamos de escribirte?",
    sub: (email: string) =>
      `No volveremos a escribir a ${email} para preguntarte qué tal tu visita. Los correos de tus reservas (la confirmación y el recordatorio) te seguirán llegando.`,
    button: "Sí, darme de baja",
    doneTitle: "Hecho",
    doneSub: "No volveremos a escribirte para pedirte opinión. Los correos de tus reservas te seguirán llegando.",
    invalidTitle: "Este enlace no funciona",
    invalidSub: `Puede que esté incompleto. Si no quieres que te escribamos, responde a cualquiera de nuestros correos o escríbenos a ${SITE.email}.`,
    error: "No hemos podido guardarlo. Prueba otra vez en un momento.",
    prueba: "Correo de prueba: no se ha dado de baja a nadie.",
    yourEmail: "tu email",
    back: "Volver al inicio",
  },
  ca: {
    title: "Deixem d’escriure’t?",
    sub: (email: string) =>
      `No tornarem a escriure a ${email} per preguntar-te com va anar la visita. Els correus de les teves reserves (la confirmació i el recordatori) et continuaran arribant.`,
    button: "Sí, dona’m de baixa",
    doneTitle: "Fet",
    doneSub: "No et tornarem a escriure per demanar-te l’opinió. Els correus de les teves reserves et continuaran arribant.",
    invalidTitle: "Aquest enllaç no funciona",
    invalidSub: `Potser està incomplet. Si no vols que t’escrivim, respon qualsevol dels nostres correus o escriu-nos a ${SITE.email}.`,
    error: "No ho hem pogut desar. Torna-ho a provar d’aquí a un moment.",
    prueba: "Correu de prova: no s’ha donat de baixa ningú.",
    yourEmail: "el teu correu",
    back: "Tornar a l’inici",
  },
  en: {
    title: "Stop these emails?",
    sub: (email: string) =>
      `We won’t write to ${email} again to ask how your visit went. You’ll still get the emails about your bookings (confirmation and reminder).`,
    button: "Yes, unsubscribe me",
    doneTitle: "Done",
    doneSub: "We won’t write to ask for your review again. You’ll still get the emails about your bookings.",
    invalidTitle: "This link doesn’t work",
    invalidSub: `It may be incomplete. If you’d rather we didn’t write, reply to any of our emails or write to ${SITE.email}.`,
    error: "We couldn’t save it. Please try again in a moment.",
    prueba: "Test email: nobody has been unsubscribed.",
    yourEmail: "your email",
    back: "Back to home",
  },
} as const;

/** m•••@gmail.com: lo justo para reconocer el email sin enseñarlo entero */
function tapaEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "";
  return `${user.charAt(0)}•••@${domain}`;
}

export default async function BajaPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: string };
  searchParams: { t?: string; ok?: string; error?: string };
}) {
  const tx = TX[(locale as keyof typeof TX)] ?? TX.es;
  const token = searchParams.t ?? "";
  const done = searchParams.ok === "1" || searchParams.ok === "prueba";
  const prueba = searchParams.ok === "prueba" || token === TOKEN_PRUEBA;
  const envio = !done && token && !prueba ? await buscarEnvio(token) : null;
  const valid = done || prueba || !!envio;

  return (
    <Shell>
      <div className="cdm-col">
        <div className="cdm-sign center" role={done ? "status" : undefined}>
          {done ? (
            <>
              <div className="cdm-badge"><Check aria-hidden /></div>
              <h1 className="cdm-big">{tx.doneTitle}</h1>
              <p className="cdm-sub">{tx.doneSub}</p>
              {prueba && <p className="cdm-sub" style={{ marginTop: 10, fontWeight: 700 }}>{tx.prueba}</p>}
            </>
          ) : !valid ? (
            <>
              <h1 className="cdm-big">{tx.invalidTitle}</h1>
              <p className="cdm-sub">{tx.invalidSub}</p>
            </>
          ) : (
            <>
              <h1 className="cdm-big">{tx.title}</h1>
              <p className="cdm-sub">{tx.sub(envio ? tapaEmail(envio.email) || tx.yourEmail : tx.yourEmail)}</p>
              {searchParams.error && (
                <p className="cdm-sub" role="alert" style={{ marginTop: 10, fontWeight: 700 }}>{tx.error}</p>
              )}
              <form action={darseDeBaja} className="cdm-btns">
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="locale" value={locale} />
                <button type="submit" className="cdm-btn bg-primary text-primary-foreground inline-flex items-center justify-center">
                  {tx.button}
                </button>
              </form>
            </>
          )}
        </div>
        <p className="cdm-center" style={{ marginTop: 18 }}>
          <Link href={`/${locale}`} className="cdm-link">{tx.back}</Link>
        </p>
      </div>
    </Shell>
  );
}
