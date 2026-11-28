# Operator architecture

## One core, three clients

```text
                 Operator Domain Core
       Graph + Registry + Transactions + Policies
                  /         |         \
             AI tools      Visual UI    Code/CLI
```

The visual editor must not manipulate Dataverse JSON directly. It edits a versioned intermediate representation (IR). The same IR is used by AI tools and code. Resource adapters compile IR operations to Power Platform-specific patches.

## Future UI
Recommended stack: Next.js + React Flow for node/edge editing, Monaco Editor for code mode, a TypeScript API layer, and the existing Operator core as a package. Visual and code modes edit the same operation document.

```ts
type OperationDocument = {
  version: 1;
  scope: { environment: string; solutionId?: string };
  nodes: OperatorNode[];
  edges: OperatorEdge[];
  policies: PolicySet;
};
```

Connector bricks should be plugins with manifest, input/output schemas, risk rules, validator and compiler. Do not copy Power Automate's proprietary designer model as the product model.