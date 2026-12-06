export function prismaDatasourceUrl(connectionString: string): string {
  if (!URL.canParse(connectionString)) {
    return connectionString;
  }

  const url = new URL(connectionString);
  const sslModes = url.searchParams.getAll("sslmode");
  if (!sslModes.includes("verify-full")) {
    return connectionString;
  }

  const conflictingOptions = [
    "ssl",
    "sslcert",
    "sslkey",
    "sslrootcert",
    "sslidentity",
    "sslpassword",
    "uselibpqcompat",
    "sslnegotiation",
  ];
  const sslAcceptModes = url.searchParams.getAll("sslaccept");
  if (
    sslModes.length !== 1 ||
    sslAcceptModes.length > 1 ||
    (sslAcceptModes.length === 1 && sslAcceptModes[0] !== "strict") ||
    url.searchParams.getAll("host").length > 1 ||
    conflictingOptions.some((option) => url.searchParams.has(option))
  ) {
    throw new Error(
      "DATABASE_URL has conflicting TLS options; use sslmode=verify-full without custom TLS parameters.",
    );
  }

  url.searchParams.set("sslmode", "require");
  url.searchParams.set("sslaccept", "strict");
  return url.toString();
}
