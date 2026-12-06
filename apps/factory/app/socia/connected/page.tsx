// Where Zernio returns the person after they connect (or reconnect) a page
// through the Socia app (packages/lib/socia connectLink). Static and standalone.
export default function SociaConnectedPage() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "0.5rem",
        padding: "2rem",
        textAlign: "center",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Page connected</h1>
      <p style={{ color: "#555", margin: 0 }}>You can return to Socia now.</p>
    </main>
  );
}
