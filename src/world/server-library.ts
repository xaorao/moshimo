import { createLibrary, defineComponent } from "@openuidev/lang-core";
import { ALL_SPECS, COMPONENT_GROUPS } from "./schema";
import { WORLD_FUNCTIONS } from "./functions";

export const serverLibrary = createLibrary({
  id: "moshimo-world",
  root: "World",
  components: ALL_SPECS.map((s) => defineComponent({ name: s.name, description: s.description, props: s.props, component: null })),
  componentGroups: COMPONENT_GROUPS,
  functions: WORLD_FUNCTIONS,
});
