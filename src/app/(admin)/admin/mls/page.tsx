/** Nothing connects an MLS yet (no code sets a workspace's mlsConnections), so there is nothing to read or to press. */
export default function MlsConnectionsPage() {
  return (
    <div>
      <h1 className="text-2xl text-primary">MLS connections</h1>
      <p className="mt-4 text-sm text-muted-foreground">No MLS is connected yet, so there is nothing to show here.</p>
    </div>
  );
}
