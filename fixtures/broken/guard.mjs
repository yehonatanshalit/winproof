if (import.meta.url === `file://${process.argv[1]}`) console.log("GUARD-RAN");
else console.log("guard did NOT run. url=", import.meta.url, " argv1=", process.argv[1]);
