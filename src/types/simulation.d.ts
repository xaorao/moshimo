declare module "simulation" {
  export type Value = string | number;
  export interface Primitive {
    name: string;
    note?: string;
  }
  export type Stock = Primitive;
  export type Flow = Primitive;
  export type Variable = Primitive;
  export type State = Primitive;
  export type Transition = Primitive;
  export type Action = Primitive;
  export type Population = Primitive;
  export type Link = Primitive;
  export interface Agent extends Primitive {
    State(config: { name: string; startActive?: string | boolean; residency?: Value; note?: string }): State;
    Transition(start: State | null, end: State | null, config: { name?: string; trigger?: "Timeout" | "Probability" | "Condition"; value?: Value; repeat?: boolean; recalculate?: boolean }): Transition;
    Variable(config: { name: string; value?: Value; units?: string }): Variable;
    Action(config: { name: string; trigger?: "Timeout" | "Probability" | "Condition"; value?: Value; action?: string; repeat?: boolean; recalculate?: boolean }): Action;
    Link(a: Primitive, b: Primitive, config?: { biDirectional?: boolean }): Link;
  }
  export interface Results {
    times(): number[];
    series(p: Primitive): unknown[];
    value(p: Primitive, time?: number | null): unknown;
  }
  export interface ModelConfig {
    timeStart?: number;
    timeLength?: number;
    timeStep?: number;
    algorithm?: "Euler" | "RK4";
    timeUnits?: "Seconds" | "Minutes" | "Hours" | "Days" | "Weeks" | "Months" | "Years";
  }
  export class Model {
    constructor(config?: ModelConfig);
    Stock(config: { name: string; initial?: Value; units?: string; nonNegative?: boolean; type?: "Store" | "Conveyor"; delay?: Value; note?: string; constraints?: { min?: number; max?: number } }): Stock;
    Flow(start: Stock | null, end: Stock | null, config: { name: string; rate?: Value; units?: string; nonNegative?: boolean; note?: string }): Flow;
    Variable(config: { name: string; value?: Value; units?: string; note?: string; constraints?: { min?: number; max?: number } }): Variable;
    Converter(config: { name: string; input?: "Time" | Primitive; values?: { x: number; y: number }[]; interpolation?: "Discrete" | "Linear" }): Variable;
    Action(config: { name: string; trigger?: "Timeout" | "Probability" | "Condition"; value?: Value; action?: string; repeat?: boolean; recalculate?: boolean }): Action;
    Agent(config: { name: string }): Agent;
    Population(config: { name: string; populationSize?: number; agentBase?: Agent; geoWidth?: Value; geoHeight?: Value; geoPlacementType?: "Random" | "Network" | "Grid" | "Ellipse" | "Custom Function"; networkType?: "None" | "Random" | "Custom Function"; networkFunction?: string }): Population;
    Link(a: Primitive, b: Primitive, config?: { biDirectional?: boolean }): Link;
    simulate(): Results;
  }
}
