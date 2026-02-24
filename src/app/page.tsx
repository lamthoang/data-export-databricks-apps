import DataExplorer from "@/components/DataExplorer";
import AppHeader from "@/components/AppHeader";
import { getConfig } from "@/lib/config";

export default function Home() {
  const cfg = getConfig();
  const configured = !!cfg.lakebaseApiUrl;

  return (
    <div className="flex flex-col h-screen">
      <AppHeader />

      {configured ? (
        <DataExplorer defaultSchema={cfg.lakebaseSchema} />
      ) : (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-lg space-y-4">
            <h2 className="text-xl font-semibold">Configuration Required</h2>
            <p className="text-muted-foreground">
              Set <code className="text-foreground font-mono text-sm bg-muted px-1.5 py-0.5 rounded">lakebase_api_url</code> in{" "}
              <code className="font-mono bg-muted px-1 rounded">config.yml</code>.
            </p>
            <ol className="list-decimal list-inside space-y-2 text-sm text-muted-foreground">
              <li>Open your Lakebase project in the Databricks workspace.</li>
              <li>Go to <strong className="text-foreground">Data API</strong> and enable it.</li>
              <li>Copy the <strong className="text-foreground">API URL</strong>.</li>
              <li>
                Paste it into <code className="font-mono bg-muted px-1 rounded">config.yml</code>.
              </li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
