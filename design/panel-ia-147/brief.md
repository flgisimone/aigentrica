# Panel IA — Workspace and earlier sessions (#147)

## Design Brief

Goal (F148-01, issue #147 of aigentrica-site, F138-IA-01, P2): on first use the Workspace and the reports of closed sessions must be found from the panel's main navigation, without opening the project selector.

Proposal (AIWDA-04, flow AIWDA-02, texts AIWDA-10):

1. A fixed «Workspace» item at the top of the sidebar navigation, above Sessions, Cowork and Project. Inside the Workspace the same place shows «← Back to {project}», or «Choose project» when there is none. The selector's «All projects» row stays.
2. Activity gets two tabs at the top, «Live» and «Earlier sessions» (address #/activity/past), replacing the section under the live stream. With the project folder missing it opens on «Earlier sessions»; the empty «Live» tab and the end of Agents link to «Reports of earlier sessions».
3. Colours, components and motion as the current panel (shadcn base-nova, F85 transitions): no new tokens.

Sample data in the mockup is invented (project «example-project»).
