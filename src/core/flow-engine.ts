/**
 * B3: Flow Engine — CrewAI 이벤트 기반 워크플로우
 */
export type FlowStatus = "pending" | "running" | "completed" | "failed" | "paused";

export interface FlowNode {
  id: string;
  name: string;
  handler: (input: any, state: FlowState) => Promise<any>;
  dependencies: string[]; // 선행 노드 ID
  status: FlowStatus;
  result?: any;
  error?: string;
}

export interface FlowState {
  id: string;
  data: Record<string, any>;
  checkpoints: Array<{ nodeId: string; timestamp: string; state: Record<string, any> }>;
}

export interface FlowDefinition {
  id: string;
  name: string;
  nodes: FlowNode[];
  state: FlowState;
  status: FlowStatus;
  createdAt: string;
}

export class FlowEngine {
  private flows: Map<string, FlowDefinition> = new Map();
  private listeners: Map<string, Array<(event: string, data: any) => void>> = new Map();

  create(name: string, nodes: Omit<FlowNode, "status" | "result">[]): FlowDefinition {
    const id = `flow_${Date.now().toString(36)}`;
    const flow: FlowDefinition = {
      id, name, status: "pending", createdAt: new Date().toISOString(),
      nodes: nodes.map(n => ({ ...n, status: "pending" as FlowStatus })),
      state: { id, data: {}, checkpoints: [] },
    };
    this.flows.set(id, flow);
    return flow;
  }

  // DAG 순환참조 검증 (무한루프 방지)
  private validateDAG(nodes: FlowNode[]): void {
    const visited = new Set<string>();
    const inStack = new Set<string>();
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    
    const dfs = (id: string): void => {
      if (inStack.has(id)) throw new Error(`Circular dependency detected: ${id}`);
      if (visited.has(id)) return;
      inStack.add(id);
      const node = nodeMap.get(id);
      if (node) { for (const dep of node.dependencies) dfs(dep); }
      inStack.delete(id);
      visited.add(id);
    };
    for (const node of nodes) dfs(node.id);
  }

  async execute(flowId: string): Promise<FlowDefinition> {
    const flow = this.flows.get(flowId);
    if (!flow) throw new Error(`Flow ${flowId} not found`);
    this.validateDAG(flow.nodes);
    flow.status = "running";

    while (true) {
      const ready = flow.nodes.filter(n =>
        n.status === "pending" &&
        n.dependencies.every(dep => flow.nodes.find(d => d.id === dep)?.status === "completed")
      );
      if (ready.length === 0) break;

      // 병렬 실행 (and_ 패턴)
      await Promise.all(ready.map(async (node) => {
        node.status = "running";
        this.emit(flowId, "node_start", { nodeId: node.id });
        try {
          node.result = await node.handler(this.getNodeInputs(flow, node), flow.state);
          node.status = "completed";
          flow.state.data[node.id] = node.result;
          // 체크포인트 저장
          flow.state.checkpoints.push({ nodeId: node.id, timestamp: new Date().toISOString(), state: { ...flow.state.data } });
          this.emit(flowId, "node_complete", { nodeId: node.id, result: node.result });
        } catch (err: any) {
          node.status = "failed";
          node.error = err.message;
          flow.status = "failed";
          this.emit(flowId, "node_fail", { nodeId: node.id, error: err.message });
        }
      }));

      if (flow.nodes.some(n => n.status === "failed")) break;
    }

    if (!flow.nodes.some(n => n.status === "failed")) {
      flow.status = flow.nodes.every(n => n.status === "completed") ? "completed" : "failed";
    }
    this.emit(flowId, "flow_complete", { status: flow.status });
    return flow;
  }

  // Durable: 체크포인트에서 재개 (B4)
  async resume(flowId: string): Promise<FlowDefinition> {
    const flow = this.flows.get(flowId);
    if (!flow) throw new Error(`Flow ${flowId} not found`);
    this.validateDAG(flow.nodes);
    // 실패한 노드를 pending으로 리셋
    for (const node of flow.nodes) {
      if (node.status === "failed") node.status = "pending";
    }
    flow.status = "running";
    return this.execute(flowId);
  }

  // Fork (상태 분기)
  fork(flowId: string): FlowDefinition | null {
    const original = this.flows.get(flowId);
    if (!original) return null;
    // 상태만 JSON 으로 깊은 복사하고 handler 는 참조로 옮긴다. 예전에는 플로우
    // 전체를 JSON 왕복시켜 노드의 handler 가 소실됐고, 그래도 fork 는 성공한 것처럼
    // 보였다. 분기본을 실행하면 handler 가 undefined 라 전 노드가 failed 로 떨어지는데
    // 그 실패가 execute 의 catch 에 삼켜져 원인이 드러나지 않았다.
    const forked: FlowDefinition = {
      ...original,
      id: `flow_${Date.now().toString(36)}_fork`,
      nodes: original.nodes.map(node => ({
        ...node,
        dependencies: [...node.dependencies],
        result: node.result === undefined ? undefined : JSON.parse(JSON.stringify(node.result)),
      })),
      state: {
        id: "",
        data: JSON.parse(JSON.stringify(original.state.data)),
        checkpoints: JSON.parse(JSON.stringify(original.state.checkpoints)),
      },
    };
    forked.state.id = forked.id;
    this.flows.set(forked.id, forked);
    return forked;
  }

  // 이벤트 리스너 (listen 패턴)
  on(flowId: string, handler: (event: string, data: any) => void): void {
    if (!this.listeners.has(flowId)) this.listeners.set(flowId, []);
    this.listeners.get(flowId)!.push(handler);
  }

  private emit(flowId: string, event: string, data: any): void {
    const handlers = this.listeners.get(flowId) || [];
    for (const h of handlers) h(event, data);
  }

  private getNodeInputs(flow: FlowDefinition, node: FlowNode): any {
    const inputs: Record<string, any> = {};
    for (const dep of node.dependencies) {
      inputs[dep] = flow.state.data[dep];
    }
    return inputs;
  }

  get(flowId: string): FlowDefinition | undefined { return this.flows.get(flowId); }
  getAll(): FlowDefinition[] { return Array.from(this.flows.values()); }
}
