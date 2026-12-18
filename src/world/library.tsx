"use client";

import { createLibrary, defineComponent } from "@openuidev/react-lang";
import type { ComponentRenderer } from "@openuidev/react-lang";
import { ALL_SPECS, COMPONENT_GROUPS } from "./schema";
import { WORLD_FUNCTIONS } from "./functions";
import { WorldView, Inline } from "./views/world";
import { DecisionView, GameView, ModelView, MotionView, PassiveEngineView } from "./views/engines";
import { ChoiceView, GroupView, SliderView, ToggleView } from "./views/controls";
import { CausesView, ChartView, LedgerView, RankingView, ReadoutView, SpreadView, StatusView } from "./views/outcomes";
import { ChallengeView, ExplainView, RealityCheckView, SuggestView } from "./views/learn";
import { LabView } from "./views/stage-lab";
import { CityView, CrowdView, HabitatView, ShopView, TanksView } from "./views/stage-systems";
import { CanvasView, PathsView, RoomView, TabletopView } from "./views/stage-play";

type AnyProps = { props: Record<string, unknown> };

const VIEWS: Record<string, (p: AnyProps) => React.ReactNode> = {
  World: WorldView,
  Model: ModelView,
  Motion: MotionView,
  Game: GameView,
  Decision: DecisionView,
  Conversation: ({ props }) => <PassiveEngineView props={props} kind="conversation" />,
  Sandbox: ({ props }) => <PassiveEngineView props={props} kind="sandbox" />,
  Slider: SliderView,
  Toggle: ToggleView,
  Choice: ChoiceView,
  Group: GroupView,
  Readout: ReadoutView,
  Chart: ChartView,
  Status: StatusView,
  Ledger: LedgerView,
  Spread: SpreadView,
  Ranking: RankingView,
  Causes: CausesView,
  Lab: LabView,
  Tanks: TanksView,
  Crowd: CrowdView,
  Shop: ShopView,
  City: CityView,
  Habitat: HabitatView,
  Tabletop: TabletopView,
  Paths: PathsView,
  Room: RoomView,
  Canvas: CanvasView,
  Explain: ExplainView,
  Challenge: ChallengeView,
  RealityCheck: RealityCheckView,
  Suggest: SuggestView,
};

export const worldLibrary = createLibrary({
  id: "moshimo-world",
  root: "World",
  components: ALL_SPECS.map((s) => {
    const View = VIEWS[s.name];
    const component = (View ?? ((p: AnyProps) => <Inline props={p.props} name={s.name} />)) as unknown as ComponentRenderer<Record<string, unknown>>;
    return defineComponent({ name: s.name, description: s.description, props: s.props, component: component as never });
  }),
  componentGroups: COMPONENT_GROUPS,
  functions: WORLD_FUNCTIONS,
});
