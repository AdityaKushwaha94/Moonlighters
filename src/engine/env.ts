// Imported first by every engine entry point, before Omega loads.
// The night run must not phone home or check for updates.
process.env.OMEGA_TELEMETRY ??= "0";
process.env.OMEGA_NO_UPDATE_CHECK ??= "1";
process.env.DO_NOT_TRACK ??= "1";
