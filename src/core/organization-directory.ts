export const NOVA_AX_ORGANIZATION_ID = "org_nova-ax";
export const UI_INSPECTION_ORGANIZATION_ID = "org_ui-inspection";
export const UI_COMPANY_DISPLAY_NAME = "UI회사";
export const UI_FUNCTION_DESIGN_TEAM_ID = "team_ui-function-design";
export const UI_VISUAL_DESIGN_TEAM_ID = "team_ui-visual-design";
export const UI_UX_DESIGN_TEAM_ID = "team_ui-ux-design";
export const UI_AX_DESIGN_TEAM_ID = "team_ui-ax-design";
export const UI_AI_INTERACTION_DESIGN_TEAM_ID = "team_ui-ai-interaction-design";
export const UI_E2E_TEAM_ID = "team_ui-e2e-verification";
export const UI_VISUAL_REGRESSION_TEAM_ID = "team_ui-visual-regression";
export const UI_ACCESSIBILITY_TEAM_ID = "team_ui-accessibility";
export const UI_AUDIT_APPROVAL_TEAM_ID = "team_ui-audit-approval";

export const NOVA_AX_KOREAN_TEAM_NAMES: Readonly<Record<string, string>> = {
  "team_governance-officer": "거버넌스 감사팀",
  "team_ax-security": "보안 검사팀",
  "team_hr-director": "팀 생애주기 인사팀",
  "team_ax-docs": "문서·명세 관리팀",
  "team_ax-git": "Git 형상관리팀",
  "team_infra-engineer": "인프라 운영팀",
  "team_marketing-lead": "마케팅 운영팀",
  "team_ax-research": "조사·연구팀",
  "team_support-lead": "지원 운영팀",
  "team_ax-expert-security": "보안 전문가팀",
  "team_ax-business-operations-2026": "사업운영·매출분석팀",
  "team_ax-decision-coordination-2026": "의사결정·조정실",
};

export const UI_INSPECTION_TEAM_DEFINITIONS = [
  {
    id: UI_FUNCTION_DESIGN_TEAM_ID,
    slug: "ui-function-design",
    name: "기능·정보구조 설계팀",
    description: "요구 기능, 사용자 흐름, 화면 상태, 정보구조와 오류·복구 동작 설계",
    color: "#38bdf8",
    providerPolicy: {
      requiredCapabilities: ["design"],
      preferredCapabilities: ["architecture", "analysis"],
      preferredRoles: ["Architect", "Engineer"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "구현 전에 기능 요구사항을 화면·상태·전환·오류·복구 흐름으로 설계한다. "
      + "설계 산출물에는 정상·빈 상태·로딩·실패·권한 차단과 완료 기준을 포함한다.",
  },
  {
    id: UI_VISUAL_DESIGN_TEAM_ID,
    slug: "ui-visual-design",
    name: "UI·비주얼 시스템 설계팀",
    description: "컴포넌트, 레이아웃, 타이포그래피, 색상, 반응형 디자인 시스템 설계",
    color: "#c084fc",
    providerPolicy: {
      requiredCapabilities: ["visual"],
      preferredCapabilities: ["ui-ux", "design"],
      preferredRoles: ["Designer", "Reviewer"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "기능 구조를 일관된 컴포넌트와 시각 계층으로 변환하고 데스크톱·모바일 반응형 규칙, "
      + "타이포그래피, 색상, 간격과 상태 표현을 설계한다.",
  },
  {
    id: UI_UX_DESIGN_TEAM_ID,
    slug: "ui-ux-design",
    name: "UX·사용성 설계팀",
    description: "사용자 목표, 탐색 비용, 피드백, 오류 예방과 학습 용이성 설계",
    color: "#fb7185",
    providerPolicy: {
      requiredCapabilities: ["ui-ux"],
      preferredCapabilities: ["analysis", "design"],
      preferredRoles: ["Designer", "Reviewer"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "사용자가 최소한의 인지 부하로 목표를 완료하도록 탐색, 문구, 피드백, 오류 예방과 "
      + "복구 흐름을 설계하고 사용성 확인 기준을 정의한다.",
  },
  {
    id: UI_AX_DESIGN_TEAM_ID,
    slug: "ui-ax-design",
    name: "AX·에이전트 경험 설계팀",
    description: "AI 에이전트의 작업 상태, 권한, 진행, 실패, 재시도와 인계 경험 설계",
    color: "#34d399",
    providerPolicy: {
      requiredCapabilities: ["tool-use"],
      preferredCapabilities: ["function-calling", "reasoning"],
      preferredRoles: ["ToolUser", "Designer"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "에이전트가 수행하는 작업의 입력·도구 권한·진행 상태·근거·실패·재시도·사람 인계를 "
      + "사용자가 이해하고 통제할 수 있도록 AX 흐름을 설계한다.",
  },
  {
    id: UI_AI_INTERACTION_DESIGN_TEAM_ID,
    slug: "ui-ai-interaction-design",
    name: "AI 상호작용 설계팀",
    description: "AI 입력·출력, 근거, 불확실성, 안전 경계와 사람 승인 인터페이스 설계",
    color: "#60a5fa",
    providerPolicy: {
      requiredCapabilities: ["analysis"],
      preferredCapabilities: ["security", "reasoning"],
      preferredRoles: ["Commander", "Architect"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "AI의 능력과 한계를 명확히 드러내고 프롬프트 입력, 생성 결과, 근거, 불확실성, "
      + "안전 경계와 사람 승인·수정 흐름을 설계한다.",
  },
  {
    id: UI_E2E_TEAM_ID,
    slug: "ui-e2e-verification",
    name: "기능 E2E 확인팀",
    description: "Playwright 실제 브라우저 기능·상태·핵심 사용자 흐름과 콘솔 오류 검사",
    color: "#22d3ee",
    providerPolicy: {
      requiredCapabilities: ["testing"],
      preferredCapabilities: ["verification", "code"],
      preferredRoles: ["Engineer", "Reviewer"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "실제 브라우저에서 스냅샷 후 핵심 흐름을 수행하고 trace·스크린샷·콘솔 오류 증거를 남긴다. "
      + "자기 결과를 최종 승인하지 않는다.",
  },
  {
    id: UI_VISUAL_REGRESSION_TEAM_ID,
    slug: "ui-visual-regression",
    name: "가독성·디자인 검사팀",
    description: "데스크톱·모바일 가독성, 시각 계층, 한글 잘림, 겹침과 디자인 회귀 검사",
    color: "#a78bfa",
    providerPolicy: {
      requiredCapabilities: ["visual"],
      preferredCapabilities: ["bug-detection", "review"],
      preferredRoles: ["Reviewer", "Designer"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "데스크톱과 모바일 뷰포트에서 한글 회사·팀명 잘림, 겹침, 오버플로, 대비와 회귀를 "
      + "스크린샷으로 비교한다.",
  },
  {
    id: UI_ACCESSIBILITY_TEAM_ID,
    slug: "ui-accessibility",
    name: "접근성·사용성 검사팀",
    description: "키보드 탐색, 의미 구조, 상태 전달, 사용성 휴리스틱과 접근성 검사",
    color: "#f59e0b",
    providerPolicy: {
      requiredCapabilities: ["analysis"],
      preferredCapabilities: ["review", "bug-detection"],
      preferredRoles: ["Reviewer", "ToolUser"],
      minimumCandidates: 1,
      assignmentSize: 2,
      fallback: "relax-preferences",
    },
    charter:
      "키보드 전용 탐색, 의미 구조, 포커스, 상태 전달, 색 대비와 읽기 순서를 검사하고 "
      + "재현 가능한 실패 증거를 남긴다.",
  },
  {
    id: UI_AUDIT_APPROVAL_TEAM_ID,
    slug: "ui-audit-approval",
    name: "UI 독립 감사 승인팀",
    description: "설계·기능·가독성·디자인·사용성 증거 교차검토와 6/6 최종 승인 전담",
    color: "#22c55e",
    providerPolicy: {
      requiredCapabilities: ["review"],
      preferredCapabilities: ["security", "verification", "validation"],
      preferredRoles: ["Reviewer", "Commander"],
      minimumCandidates: 1,
      assignmentSize: 3,
      fallback: "strict",
    },
    charter:
      "설계·실행팀과 분리된 독립 승인팀이다. 기능·UI·UX·AX·AI 설계와 E2E·시각·접근성 증거를 "
      + "교차검토하고 Nova-AX 6/6 영수증 소비 전에는 통과시키지 않는다.",
  },
] as const;

export const UI_INSPECTION_ORGANIZATION_PROVIDER_POLICY = {
  requiredCapabilities: ["architecture"],
  preferredCapabilities: ["design", "analysis"],
  preferredRoles: ["Architect", "Commander"],
  minimumCandidates: 1,
  assignmentSize: 2,
  fallback: "relax-preferences",
} as const;

/** Nova-AX 회사 자체 범위. 조직 정책은 소속 팀 정책의 상위 기본값이 된다. */
export const NOVA_AX_ORGANIZATION_PROVIDER_POLICY = {
  requiredCapabilities: [],
  preferredCapabilities: ["analysis", "code", "review"],
  preferredRoles: ["Commander", "Architect"],
  minimumCandidates: 1,
  assignmentSize: 2,
  fallback: "relax-preferences",
} as const;

/**
 * Nova-AX 소속 팀의 역량 정책. provider id 를 직접 적지 않는다 —
 * 어떤 provider 가 팀 작업을 수행할지는 NCO 배정 권한이 실시간 가용성으로 결정한다.
 */
export const NOVA_AX_TEAM_PROVIDER_POLICIES: Readonly<Record<string, ProviderPolicyDefinition>> = {
  "team_ax-business-operations-2026": {
    requiredCapabilities: [],
    preferredCapabilities: ["analysis", "reporting", "korean"],
    preferredRoles: ["Architect", "Coder"],
    minimumCandidates: 1,
    assignmentSize: 2,
    fallback: "relax-preferences",
  },
  "team_ax-decision-coordination-2026": {
    requiredCapabilities: [],
    preferredCapabilities: ["decision", "delegation", "reasoning"],
    preferredRoles: ["Commander", "ToolUser"],
    minimumCandidates: 1,
    assignmentSize: 2,
    fallback: "relax-preferences",
  },
};

/**
 * UI 팀의 정적 provider 멤버·lead 를 실제로 지울지 여부.
 *
 * 기본값은 꺼짐이다. 서버 재기동은 흔하고, 부팅 한 번이 원장에서 19개 멤버 행을
 * 지우는 파괴적 동작이어서는 안 된다. 배정이 팀마다 2개 이상 후보를 안정적으로
 * 내놓는 것을 확인한 뒤 AX_UI_TEAM_MEMBER_CLEANUP=1 로 명시적으로 켠다.
 */
export function uiTeamMemberCleanupEnabled(): boolean {
  const raw = (process.env.AX_UI_TEAM_MEMBER_CLEANUP || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

export interface ProviderPolicyDefinition {
  requiredCapabilities: readonly string[];
  preferredCapabilities: readonly string[];
  preferredRoles: readonly string[];
  minimumCandidates: number;
  assignmentSize: number;
  fallback: string;
}

/**
 * 정책을 "배정 가능한" 형태로 정규화한다.
 *
 * requiredCapabilities 는 NCO 배정에서 후보를 실제로 탈락시키는 유일한 역량 필드다.
 * 단일 provider 만 보유한 역량(visual·ui-ux·tool-use 는 각각 agy·agy·hermes 단독)을
 * required 로 두면 그 provider 가 offline 인 순간 팀이 영구 unassignable 이 되고,
 * NCO 가 기본값 enforce 모드이므로 409 provider_assignment_unavailable 로 팀 작업이
 * 통째로 차단된다. 따라서 도메인 역량은 preferred(점수 가중)로 내리고 required 는 비운다.
 * 팀의 성격은 preferredCapabilities·preferredRoles 의 가중치로 유지된다.
 */
export function toAssignablePolicy(policy: ProviderPolicyDefinition): Record<string, unknown> {
  const preferred = [
    ...policy.requiredCapabilities,
    ...policy.preferredCapabilities,
  ].filter((capability, index, all) => all.indexOf(capability) === index);
  return {
    requiredCapabilities: [],
    preferredCapabilities: preferred,
    preferredRoles: [...policy.preferredRoles],
    minimumCandidates: Math.max(1, policy.minimumCandidates),
    assignmentSize: Math.max(1, policy.assignmentSize),
    fallback: policy.fallback,
  };
}

export interface OrganizationDirectoryTeam {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  lead: string | null;
  color: string | null;
  isActive: boolean;
  isAlwaysOn: boolean;
  status: string;
  providerPolicy: Record<string, unknown> | null;
  providerAssignment: Record<string, unknown> | null;
  providerAssignmentStale: boolean;
  legacyProviderHints: { lead: string | null; members: string[] };
}

export interface OrganizationDirectoryEntry {
  id: string;
  name: string;
  manager: string | null;
  isActive: boolean;
  isAlwaysOn: boolean;
  teams: OrganizationDirectoryTeam[];
  providerPolicy: Record<string, unknown> | null;
  providerAssignment: Record<string, unknown> | null;
  providerAssignmentStale: boolean;
  legacyProviderHints: { manager: string | null };
}

type FetchLike = typeof fetch;

/**
 * NCO 디렉터리 조회 상한(ms). NCO가 포화되면 /api/organizations·/api/teams 가
 * 10초를 넘기므로 기존 8초 고정값은 정상 응답까지 abort 시켰다.
 */
export const NCO_DIRECTORY_TIMEOUT_MS = (() => {
  const configured = Number(process.env.AX_NCO_DIRECTORY_TIMEOUT_MS || 20_000);
  return Number.isFinite(configured) && configured > 0 ? Math.max(1_000, configured) : 20_000;
})();

async function requestJson(
  fetcher: FetchLike,
  baseUrl: string,
  path: string,
  init?: RequestInit,
  acceptedStatuses: number[] = [],
): Promise<{ status: number; body: any }> {
  const response = await fetcher(`${baseUrl}${path}`, {
    signal: AbortSignal.timeout(NCO_DIRECTORY_TIMEOUT_MS),
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok && !acceptedStatuses.includes(response.status)) {
    throw new Error(`${init?.method ?? "GET"} ${path} returned HTTP ${response.status}: ${JSON.stringify(body)}`);
  }
  return { status: response.status, body };
}

async function patchJson(
  fetcher: FetchLike,
  baseUrl: string,
  path: string,
  body: Record<string, unknown>,
): Promise<void> {
  await requestJson(fetcher, baseUrl, path, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

interface ProviderDirectoryState {
  policy: Record<string, unknown> | null;
  assignment: Record<string, unknown> | null;
  stale: boolean;
}

async function loadProviderDirectoryState(
  fetcher: FetchLike,
  baseUrl: string,
  plural: "organizations" | "teams",
  id: string,
): Promise<ProviderDirectoryState> {
  const [policyResult, assignmentResult] = await Promise.all([
    requestJson(fetcher, baseUrl, `/api/${plural}/${id}/provider-policy`, undefined, [404]),
    requestJson(fetcher, baseUrl, `/api/${plural}/${id}/provider-assignment`, undefined, [404, 409]),
  ]);
  const policyRecord = policyResult.status === 200 ? policyResult.body?.policy : null;
  const assignment = assignmentResult.body?.assignment ?? null;
  return {
    policy: policyRecord?.policy ?? policyRecord ?? null,
    assignment,
    stale: assignmentResult.status === 409 || assignment?.status !== "assigned",
  };
}

export async function loadOrganizationDirectory(
  baseUrl: string,
  fetcher: FetchLike = fetch,
): Promise<OrganizationDirectoryEntry[]> {
  const [organizationResult, teamResult] = await Promise.all([
    requestJson(fetcher, baseUrl, "/api/organizations"),
    requestJson(fetcher, baseUrl, "/api/teams"),
  ]);
  const organizations = Array.isArray(organizationResult.body?.organizations)
    ? organizationResult.body.organizations
    : [];
  const teams = Array.isArray(teamResult.body?.teams) ? teamResult.body.teams : [];
  const trackedIds = new Set([NOVA_AX_ORGANIZATION_ID, UI_INSPECTION_ORGANIZATION_ID]);
  const uiTeamOrder = new Map<string, number>(
    UI_INSPECTION_TEAM_DEFINITIONS.map((definition, index) => [definition.id, index]),
  );

  const selectedOrganizations = organizations
    .filter((organization: any) => trackedIds.has(organization.id));
  const organizationStates = new Map<string, ProviderDirectoryState>();
  const teamStates = new Map<string, ProviderDirectoryState>();
  await Promise.all(selectedOrganizations.flatMap((organization: any) => [
    loadProviderDirectoryState(fetcher, baseUrl, "organizations", organization.id)
      .then((state) => organizationStates.set(organization.id, state)),
    ...teams
      .filter((team: any) => team.organizationId === organization.id)
      .map((team: any) => loadProviderDirectoryState(fetcher, baseUrl, "teams", team.id)
        .then((state) => teamStates.set(team.id, state))),
  ]));

  return selectedOrganizations
    .map((organization: any) => ({
      id: organization.id,
      name: organization.name,
      manager: organization.manager ?? null,
      isActive: organization.isActive !== false,
      isAlwaysOn: organization.isAlwaysOn !== false,
      providerPolicy: organizationStates.get(organization.id)?.policy ?? null,
      providerAssignment: organizationStates.get(organization.id)?.assignment ?? null,
      providerAssignmentStale: organizationStates.get(organization.id)?.stale ?? true,
      legacyProviderHints: { manager: organization.manager ?? null },
      teams: teams
        .filter((team: any) => team.organizationId === organization.id)
        .map((team: any) => ({
          id: team.id,
          organizationId: team.organizationId,
          name: team.name,
          description: team.description ?? null,
          lead: team.lead ?? null,
          color: team.color ?? null,
          isActive: team.isActive !== false,
          isAlwaysOn: team.isAlwaysOn !== false,
          status: typeof team.status === "string" ? team.status : "idle",
          providerPolicy: teamStates.get(team.id)?.policy ?? null,
          providerAssignment: teamStates.get(team.id)?.assignment ?? null,
          providerAssignmentStale: teamStates.get(team.id)?.stale ?? true,
          legacyProviderHints: {
            lead: team.lead ?? null,
            members: Array.isArray(team.members)
              ? team.members
                .filter((member: any) => member?.type === "provider")
                .map((member: any) => String(member.ref))
              : [],
          },
        }))
        .sort((left: OrganizationDirectoryTeam, right: OrganizationDirectoryTeam) => {
          if (organization.id !== UI_INSPECTION_ORGANIZATION_ID) return 0;
          return (uiTeamOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER)
            - (uiTeamOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER);
        }),
    }))
    .sort((left: OrganizationDirectoryEntry, right: OrganizationDirectoryEntry) =>
      left.id === NOVA_AX_ORGANIZATION_ID ? -1 : right.id === NOVA_AX_ORGANIZATION_ID ? 1 : 0
    );
}

export async function ensureKoreanUiInspectionDirectory(
  baseUrl: string,
  fetcher: FetchLike = fetch,
): Promise<OrganizationDirectoryEntry[]> {
  const [organizationResult, teamResult] = await Promise.all([
    requestJson(fetcher, baseUrl, "/api/organizations"),
    requestJson(fetcher, baseUrl, "/api/teams"),
  ]);
  const organizations = Array.isArray(organizationResult.body?.organizations)
    ? organizationResult.body.organizations
    : [];
  const teams = Array.isArray(teamResult.body?.teams) ? teamResult.body.teams : [];

  const novaAx = organizations.find((organization: any) => organization.id === NOVA_AX_ORGANIZATION_ID);
  if (novaAx && novaAx.name !== "노바 AX 회사") {
    await patchJson(fetcher, baseUrl, `/api/organizations/${NOVA_AX_ORGANIZATION_ID}`, {
      name: "노바 AX 회사",
    });
  }

  for (const [teamId, koreanName] of Object.entries(NOVA_AX_KOREAN_TEAM_NAMES)) {
    const team = teams.find((candidate: any) => candidate.id === teamId);
    if (team && team.name !== koreanName) {
      await patchJson(fetcher, baseUrl, `/api/teams/${teamId}`, { name: koreanName });
    }
  }

  const uiOrganization = organizations.find(
    (organization: any) => organization.id === UI_INSPECTION_ORGANIZATION_ID,
  );
  if (uiOrganization) {
    if (
      uiOrganization.name !== UI_COMPANY_DISPLAY_NAME
      || uiOrganization.manager !== "최고 검증 지휘관"
      || uiOrganization.isAlwaysOn === false
      || uiOrganization.isActive === false
    ) {
      await patchJson(fetcher, baseUrl, `/api/organizations/${UI_INSPECTION_ORGANIZATION_ID}`, {
        name: UI_COMPANY_DISPLAY_NAME,
        manager: "최고 검증 지휘관",
        isAlwaysOn: true,
        isActive: true,
      });
    }
  } else {
    await requestJson(fetcher, baseUrl, "/api/organizations", {
      method: "POST",
      body: JSON.stringify({
        name: UI_COMPANY_DISPLAY_NAME,
        slug: "ui-inspection",
        manager: "최고 검증 지휘관",
        isAlwaysOn: true,
        isActive: true,
      }),
    }, [409]);
  }
  await requestJson(
    fetcher,
    baseUrl,
    `/api/organizations/${UI_INSPECTION_ORGANIZATION_ID}/provider-policy`,
    {
      method: "PUT",
      body: JSON.stringify(toAssignablePolicy(UI_INSPECTION_ORGANIZATION_PROVIDER_POLICY)),
    },
  );

  // Nova-AX 회사 자체와 소속 팀도 정적 멤버가 아닌 역량 정책으로 배정받는다.
  await requestJson(
    fetcher,
    baseUrl,
    `/api/organizations/${NOVA_AX_ORGANIZATION_ID}/provider-policy`,
    {
      method: "PUT",
      body: JSON.stringify(toAssignablePolicy(NOVA_AX_ORGANIZATION_PROVIDER_POLICY)),
    },
  );
  for (const [teamId, policy] of Object.entries(NOVA_AX_TEAM_PROVIDER_POLICIES)) {
    // 원장에 없는 팀에 정책을 쓰면 404 로 전체 동기화가 중단된다. 실재 팀만 갱신한다.
    if (!teams.some((team: any) => team.id === teamId)) continue;
    await requestJson(fetcher, baseUrl, `/api/teams/${teamId}/provider-policy`, {
      method: "PUT",
      body: JSON.stringify(toAssignablePolicy(policy)),
    });
  }

  for (const definition of UI_INSPECTION_TEAM_DEFINITIONS) {
    const uiTeam = teams.find((team: any) => team.id === definition.id);
    const teamDefinition: Record<string, unknown> = {
      name: definition.name,
      organizationId: UI_INSPECTION_ORGANIZATION_ID,
      description: definition.description,
      color: definition.color,
      charter: definition.charter,
      isAlwaysOn: true,
      isActive: true,
    };
    // 정적 멤버 제거는 배정이 실제로 후보를 내놓을 때만 안전하다. 적격 provider 가
    // 0~1개인 동안 멤버를 지우면 개별 태스크 폴백(nextTeamExecutor)의 실행자 체인이
    // resolveExecutorChain 의 최종 폴백 하나로 축소된다. 그래서 기본값은 "보존"이고,
    // 서버 부팅만으로 원장이 파괴되지 않는다.
    if (uiTeamMemberCleanupEnabled()) teamDefinition.lead = null;
    if (uiTeam) {
      const requiresPatch =
        uiTeam.name !== teamDefinition.name
        || uiTeam.organizationId !== teamDefinition.organizationId
        || uiTeam.description !== teamDefinition.description
        || uiTeam.color !== teamDefinition.color
        || (uiTeamMemberCleanupEnabled() && uiTeam.lead !== null)
        || uiTeam.charter !== teamDefinition.charter
        || uiTeam.isAlwaysOn === false
        || uiTeam.isActive === false;
      if (requiresPatch) {
        await patchJson(fetcher, baseUrl, `/api/teams/${definition.id}`, teamDefinition);
      }
      const existingMembers = Array.isArray(uiTeam.members) ? uiTeam.members : [];
      const removals = uiTeamMemberCleanupEnabled()
        ? existingMembers.filter((member: any) => String(member.type) === "provider")
        : [];
      if (removals.length > 0) {
        await requestJson(fetcher, baseUrl, `/api/teams/${definition.id}/members`, {
          method: "DELETE",
          body: JSON.stringify({ members: removals }),
        });
      }
    } else {
      await requestJson(fetcher, baseUrl, "/api/teams", {
        method: "POST",
        body: JSON.stringify({
          ...teamDefinition,
          slug: definition.slug,
        }),
      }, [409]);
    }
    await requestJson(fetcher, baseUrl, `/api/teams/${definition.id}/provider-policy`, {
      method: "PUT",
      body: JSON.stringify(toAssignablePolicy(definition.providerPolicy)),
    });
  }

  return loadOrganizationDirectory(baseUrl, fetcher);
}
