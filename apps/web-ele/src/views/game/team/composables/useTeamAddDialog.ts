import type { TeamDraftRecord } from '../team-utils';

import type { TeamLineupOption, TeamRoleOption } from '#/api/core/team';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
} from 'vue';

import { ElInput, ElMessage, ElMessageBox } from 'element-plus';

import {
  createTeamApi,
  getLineupOptionsApi,
  getTeamRoleOptionsApi,
} from '#/api/core/team';

import {
  compareLineupRoleWidths,
  getAuthorLength,
  getDisplayRoleNames,
  getRoleForSlot,
  getRoleInputTokens,
  getRoleOptionByNickname,
  getRoleOptionForSlot,
  isFixedDamageStage,
  stageIdMap,
} from '../team-utils';

interface UseTeamAddDialogOptions {
  onSubmitted: () => void;
}

export function useTeamAddDialog(options: UseTeamAddDialogOptions) {
  const submitLoading = ref(false);

  const addForm = reactive({
    author: '',
    link: '',
    records: [] as TeamDraftRecord[],
  });

  const currentRecord = reactive<TeamDraftRecord>({
    stage: '',
    boss: [],
    difficulty: '',
    damage: '',
    roles: [],
    bladeType: 1,
    tailTime: '',
  });

  const roleInput = ref('');

  const roleInputRef = ref<InstanceType<typeof ElInput> | null>(null);

  function setRoleInputRef(instance: unknown) {
    roleInputRef.value = instance as InstanceType<typeof ElInput> | null;
  }

  const roleOptions = ref<TeamRoleOption[]>([]);

  const activeRoleQuery = ref('');

  const lineupSuggestions = ref<TeamLineupOption[]>([]);

  const lineupLoading = ref(false);

  let lineupRequestId = 0;

  let lineupDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  let lineupAbortController: AbortController | null = null;

  const hasLineupContext = computed(
    () =>
      Boolean(stageIdMap[currentRecord.stage]) &&
      currentRecord.boss.length > 0,
  );

  const lineupPrefixes = computed(() =>
    getRoleInputTokens(roleInput.value).slice(0, 5),
  );

  const hasLineupSearch = computed(
    () => hasLineupContext.value && lineupPrefixes.value.length > 0,
  );

  const activeRoleIndex = ref(-1);

  const authorError = ref('');

  const linkError = ref('');

  const damageError = ref('');

  const tailTimeError = ref('');

  function findRoleOption(nickname: string) {
    return getRoleOptionByNickname(nickname, roleOptions.value);
  }

  const roleSuggestions = computed(() => {
    const query = activeRoleQuery.value.trim();
    if (!query) {
      return [];
    }
    return roleOptions.value
      .filter((role) => role.nickname.startsWith(query))
      .toSorted(
        (a, b) =>
          Number(b.use_times) - Number(a.use_times) ||
          Number(a.id) - Number(b.id),
      );
  });

  function resetCurrentRecord() {
    currentRecord.stage = '';
    currentRecord.boss = [];
    currentRecord.difficulty = '';
    currentRecord.damage = '';
    currentRecord.roles = [];
    currentRecord.bladeType = 1;
    currentRecord.tailTime = '';
    roleInput.value = '';
    activeRoleQuery.value = '';
    activeRoleIndex.value = -1;
    clearLineupSuggestions();
    authorError.value = '';
    linkError.value = '';
    damageError.value = '';
    tailTimeError.value = '';
  }

  function resetNextRecord() {
    currentRecord.damage = '';
    currentRecord.tailTime = '';
    damageError.value = '';
    tailTimeError.value = '';
  }

  function handleOpen() {
    addForm.author = '';
    addForm.link = '';
    addForm.records = [];
    resetCurrentRecord();
    if (roleOptions.value.length === 0) {
      void loadRoleOptions();
    }
  }

  function validateAuthor() {
    const author = addForm.author.trim();
    if (!author) {
      authorError.value = '请输入作者';
      return false;
    }
    if (!/^[\u4E00-\u9FFFA-Za-z0-9]+$/.test(author)) {
      authorError.value = '作者只能输入中文、字母、数字';
      return false;
    }
    if (getAuthorLength(author) > 16) {
      authorError.value = '作者长度不能超过16个长度单位，最多8个汉字';
      return false;
    }
    authorError.value = '';
    return true;
  }

  function handleAuthorInput() {
    validateAuthor();
  }

  function handleAuthorBlur() {
    validateAuthor();
  }

  function handleLinkInput(value: string) {
    addForm.link = String(value ?? '');
    linkError.value = '';
  }

  function validateLink() {
    const link = addForm.link.trim();
    if (!link) {
      linkError.value = '请输入作业链接';
      return false;
    }
    try {
      const url = new URL(link);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        linkError.value = '请输入正确的链接地址';
        return false;
      }
      if (!url.hostname) {
        linkError.value = '请输入正确的链接地址';
        return false;
      }
    } catch {
      linkError.value = '请输入正确的链接地址';
      return false;
    }
    linkError.value = '';
    return true;
  }

  function handleLinkBlur() {
    if (addForm.link.trim()) {
      validateLink();
    }
  }

  function handleDamageInput(value: number | string) {
    currentRecord.damage = String(value ?? '');
    if (isFixedDamageStage(currentRecord.stage)) {
      damageError.value = '';
      return;
    }
    if (!currentRecord.damage) {
      damageError.value = '';
      return;
    }
    if (!/^\d+$/.test(currentRecord.damage)) {
      damageError.value = '伤害必须是1～99999的整数';
      return;
    }
    const damageValue = Number(currentRecord.damage);
    if (damageValue < 1 || damageValue > 99_999) {
      damageError.value = '伤害范围必须为1～99999';
      return;
    }
    damageError.value = '';
  }

  function handleDamageBlur() {
    if (!isFixedDamageStage(currentRecord.stage) && currentRecord.damage.trim()) {
      validateDamage();
    }
  }

  function validateDamage() {
    if (isFixedDamageStage(currentRecord.stage)) {
      damageError.value = '';
      return true;
    }
    const damage = currentRecord.damage.trim();
    if (!damage) {
      damageError.value = '请输入伤害';
      ElMessage.warning('请输入伤害');
      return false;
    }
    if (!/^\d+$/.test(damage)) {
      damageError.value = '伤害必须是1～99999的整数';
      ElMessage.warning('伤害必须是1～99999的整数');
      return false;
    }
    const damageValue = Number(damage);
    if (damageValue < 1 || damageValue > 99_999) {
      damageError.value = '伤害范围必须为1～99999';
      ElMessage.warning('伤害范围必须为1～99999');
      return false;
    }
    damageError.value = '';
    return true;
  }

  function validateAuthorAndLink() {
    if (!validateAuthor()) {
      ElMessage.warning(authorError.value);
      return false;
    }
    if (!validateLink()) {
      ElMessage.warning(linkError.value);
      return false;
    }
    return true;
  }

  function isSingleBossMode() {
    return currentRecord.bladeType === 2 || currentRecord.stage === 'D';
  }

  function selectStage(value: string) {
    currentRecord.stage = value;
    damageError.value = '';
    if (isFixedDamageStage(value)) {
      currentRecord.damage = '';
    }
    if (isSingleBossMode() && currentRecord.boss.length > 1) {
      currentRecord.boss = currentRecord.boss.slice(0, 1);
    }
    refreshLineupSuggestions();
  }

  function selectBladeType(value: number) {
    currentRecord.bladeType = Number(value) === 2 ? 2 : 1;
    tailTimeError.value = '';

    if (currentRecord.bladeType === 2) {
      // 尾刀只能是 D 阶段。
      currentRecord.stage = 'D';
    } else {
      currentRecord.tailTime = '';
    }

    if (isSingleBossMode() && currentRecord.boss.length > 1) {
      currentRecord.boss = currentRecord.boss.slice(0, 1);
    }
    refreshLineupSuggestions();
  }

  function handleTailTimeInput(value: number | string) {
    currentRecord.tailTime = String(value ?? '').replaceAll(/\D/g, '');
    if (!currentRecord.tailTime) {
      tailTimeError.value = '';
      return;
    }
    const time = Number(currentRecord.tailTime);
    tailTimeError.value =
      time < 21 || time > 89 ? '尾刀时间必须是21-89秒' : '';
  }

  function validateTailTime() {
    if (currentRecord.bladeType !== 2) {
      tailTimeError.value = '';
      return true;
    }
    const time = Number(currentRecord.tailTime);
    if (!currentRecord.tailTime || !/^\d+$/.test(currentRecord.tailTime)) {
      tailTimeError.value = '请输入尾刀时间';
      ElMessage.warning('请输入尾刀时间');
      return false;
    }
    if (time < 21 || time > 89) {
      tailTimeError.value = '尾刀时间必须是21-89秒';
      ElMessage.warning('尾刀时间必须是21-89秒');
      return false;
    }
    tailTimeError.value = '';
    return true;
  }

  function toggleBoss(value: string) {
    if (isSingleBossMode()) {
      // 尾刀以及整刀 D 阶段只能选择单个 Boss。
      currentRecord.boss = currentRecord.boss.includes(value) ? [] : [value];
    } else {
      const index = currentRecord.boss.indexOf(value);
      if (index === -1) {
        currentRecord.boss.push(value);
      } else {
        currentRecord.boss.splice(index, 1);
      }
    }
    refreshLineupSuggestions();
  }

  function selectDifficulty(value: string) {
    currentRecord.difficulty = value;
  }

  /**
   * 根据光标所在位置确定当前正在编辑的昵称。
   * 这样编辑或删除中间的角色时，不会错误地把最后一个昵称当作当前输入项。
   */
  function syncActiveRoleContext(value: string) {
    const inputElement = roleInputRef.value?.$el?.querySelector(
      'input',
    ) as HTMLInputElement | null;
    const rawCursorPosition = inputElement?.selectionStart ?? value.length;
    const cursorPosition = Math.max(
      0,
      Math.min(rawCursorPosition, value.length),
    );
    const tokenPattern = /[^\s,，、|]+/g;
    let match: null | RegExpExecArray;
    let tokenIndex = 0;

    while ((match = tokenPattern.exec(value)) !== null) {
      const start = match.index;
      const end = start + match[0].length;

      if (cursorPosition >= start && cursorPosition <= end) {
        activeRoleIndex.value = tokenIndex;
        activeRoleQuery.value = match[0];
        return;
      }

      if (cursorPosition < start) {
        activeRoleIndex.value = tokenIndex;
        activeRoleQuery.value = '';
        return;
      }

      tokenIndex += 1;
    }

    activeRoleIndex.value = tokenIndex;
    activeRoleQuery.value = '';
  }

  function parseRoles(value?: string) {
    const inputValue = String(value ?? roleInput.value ?? '');
    const roles = getRoleInputTokens(inputValue);

    currentRecord.roles = roles;
    syncActiveRoleContext(inputValue);
    scheduleLineupSuggestions();
  }

  function getLineupBossIds() {
    return currentRecord.boss
      .map((boss) => Number(boss.replaceAll(/\D/g, '')))
      .filter((boss) => boss >= 1 && boss <= 5);
  }

  function cancelPendingLineupRequest() {
    if (lineupDebounceTimer !== undefined) {
      clearTimeout(lineupDebounceTimer);
      lineupDebounceTimer = undefined;
    }
    if (lineupAbortController) {
      lineupAbortController.abort();
      lineupAbortController = null;
    }
    lineupRequestId += 1;
  }

  function clearLineupSuggestions() {
    cancelPendingLineupRequest();
    lineupSuggestions.value = [];
    lineupLoading.value = false;
  }

  function refreshLineupSuggestions() {
    scheduleLineupSuggestions();
  }

  function scheduleLineupSuggestions() {
    cancelPendingLineupRequest();
    lineupSuggestions.value = [];

    const prefixes = lineupPrefixes.value;
    const stage = stageIdMap[currentRecord.stage];
    const bossIds = getLineupBossIds();
    if (!stage || bossIds.length === 0 || prefixes.length === 0) {
      lineupLoading.value = false;
      return;
    }

    const requestId = lineupRequestId;
    lineupLoading.value = true;
    lineupDebounceTimer = setTimeout(() => {
      lineupDebounceTimer = undefined;
      void loadLineupSuggestions(
        {
          boss: bossIds,
          prefixes,
          stage,
        },
        requestId,
      );
    }, 200);
  }

  async function loadLineupSuggestions(
    params: {
      boss: number[];
      prefixes: string[];
      stage: number;
    },
    requestId: number,
  ) {
    const controller = new AbortController();
    lineupAbortController = controller;
    try {
      const response: any = await getLineupOptionsApi(
        params,
        controller.signal,
      );
      if (requestId !== lineupRequestId) return;
      const raw = response?.data?.data ?? response?.data ?? response;
      const data = Array.isArray(raw) ? raw : [];
      lineupSuggestions.value = data.toSorted(compareLineupRoleWidths);
    } catch (error) {
      if (requestId !== lineupRequestId) return;
      lineupSuggestions.value = [];
      console.error(error);
    } finally {
      if (lineupAbortController === controller) {
        lineupAbortController = null;
      }
      if (requestId === lineupRequestId) lineupLoading.value = false;
    }
  }

  function canDirectAddLineup(roles: string[]) {
    if (!addForm.author.trim() || !addForm.link.trim()) {
      return false;
    }
    if (
      !currentRecord.stage ||
      currentRecord.boss.length === 0 ||
      !currentRecord.difficulty
    ) {
      return false;
    }
    if (isSingleBossMode() && currentRecord.boss.length !== 1) {
      return false;
    }
    if (currentRecord.bladeType === 2 && !currentRecord.tailTime.trim()) {
      return false;
    }
    if (
      !isFixedDamageStage(currentRecord.stage) &&
      !currentRecord.damage.trim()
    ) {
      return false;
    }

    const effectiveRoles = roles.slice(0, 5);
    return (
      effectiveRoles.length > 0 &&
      !findDuplicateRole(effectiveRoles) &&
      effectiveRoles.every((nickname) => Boolean(findRoleOption(nickname)))
    );
  }

  async function selectLineupSuggestion(
    lineup: TeamLineupOption,
    addDirectlyIfReady = false,
  ) {
    const roles = lineup.roles
      .map((role) => role.nickname ?? '')
      .filter(Boolean);

    if (addDirectlyIfReady && canDirectAddLineup(roles)) {
      if (
        !validateAuthorAndLink() ||
        !validateCurrentRecord(roles)
      ) {
        return;
      }
      appendCurrentRecord(roles);
      resetNextRecord();
      ElMessage.success('作业已添加');
      return;
    }

    roleInput.value = roles.join(' ');
    currentRecord.roles = roles;
    activeRoleQuery.value = '';
    activeRoleIndex.value = -1;
    clearLineupSuggestions();
    await nextTick();
    roleInputRef.value?.focus();
    const inputElement = roleInputRef.value?.$el?.querySelector(
      'input',
    ) as HTMLInputElement | null;
    inputElement?.setSelectionRange(
      roleInput.value.length,
      roleInput.value.length,
    );
  }

  async function selectRoleSuggestion(role: TeamRoleOption) {
    const roles = getRoleInputTokens(roleInput.value);
    const roleIndex = activeRoleIndex.value;

    if (roleIndex < 0 || roleIndex > roles.length) {
      return;
    }

    if (roleIndex === roles.length) {
      roles.push(role.nickname);
    } else {
      roles[roleIndex] = role.nickname;
    }

    roleInput.value = roles.join(' ');
    currentRecord.roles = [...roles];
    scheduleLineupSuggestions();
    activeRoleQuery.value = '';
    activeRoleIndex.value = -1;

    await nextTick();
    roleInputRef.value?.focus();
    const inputElement = roleInputRef.value?.$el?.querySelector(
      'input',
    ) as HTMLInputElement | null;
    const cursorPosition = roleInput.value.length;
    inputElement?.setSelectionRange(cursorPosition, cursorPosition);
  }

  async function loadRoleOptions() {
    try {
      const response: any = await getTeamRoleOptionsApi();
      const raw = response?.data?.data ?? response?.data ?? response;
      const data = Array.isArray(raw) ? raw : [];
      roleOptions.value = data
        .filter((item: any) => item && item.nickname)
        .map((item: any) => ({
          id: Number(item.id),
          nickname: String(item.nickname),
          image_url: String(item.image_url ?? ''),
          search_area_width: Number(item.search_area_width ?? 0),
          use_times: Number(item.use_times ?? 0),
        }));
    } catch (error) {
      console.error(error);
    }
  }

  function getCurrentRoleForSlot(slotIndex: number) {
    return getRoleForSlot(
      currentRecord.roles,
      slotIndex,
      roleOptions.value,
    );
  }

  function getCurrentRoleOptionForSlot(slotIndex: number) {
    return getRoleOptionForSlot(
      currentRecord.roles,
      slotIndex,
      roleOptions.value,
    );
  }

  async function copyRecordRoles(record: TeamDraftRecord) {
    const names = getDisplayRoleNames(
      record.roles,
      roleOptions.value,
    ).join(' ');
    if (!names) {
      ElMessage.warning('当前作业没有可复制的角色');
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(names);
      } else {
        const input = document.createElement('textarea');
        input.value = names;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.append(input);
        input.select();
        document.execCommand('copy');
        input.remove();
      }
      ElMessage.success('角色昵称已复制');
    } catch {
      ElMessage.error('复制失败，请检查浏览器剪贴板权限');
    }
  }

  function findDuplicateRole(roles: string[]) {
    const effectiveRoles = roles.slice(0, 5);
    return effectiveRoles.find(
      (nickname, index) => effectiveRoles.indexOf(nickname) !== index,
    );
  }

  function validateCurrentRecord(roles = currentRecord.roles) {
    if (!currentRecord.stage) {
      ElMessage.warning('请选择阶段');
      return false;
    }
    if (currentRecord.boss.length === 0) {
      ElMessage.warning('请选择Boss');
      return false;
    }
    if (isSingleBossMode() && currentRecord.boss.length !== 1) {
      ElMessage.warning(
        currentRecord.bladeType === 2
          ? '尾刀一次只能选择一个Boss'
          : '整刀D阶段一次只能选择一个Boss',
      );
      return false;
    }
    if (!currentRecord.difficulty) {
      ElMessage.warning('请选择难度');
      return false;
    }
    if (currentRecord.bladeType === 2 && !validateTailTime()) {
      return false;
    }
    if (!isFixedDamageStage(currentRecord.stage) && !validateDamage()) {
      return false;
    }
    const effectiveRoles = roles.slice(0, 5);
    if (effectiveRoles.length === 0) {
      ElMessage.warning('请输入至少1个角色昵称');
      return false;
    }
    if (findDuplicateRole(effectiveRoles)) {
      ElMessage.warning('同一个作业中不能重复选择相同角色');
      return false;
    }
    const invalidRole = effectiveRoles.find(
      (nickname) => !findRoleOption(nickname),
    );
    if (invalidRole) {
      ElMessage.warning('请从角色候选中选择正确的角色昵称');
      return false;
    }
    return true;
  }

  function appendCurrentRecord(roles: string[]) {
    addForm.records.push({
      stage: currentRecord.stage,
      boss: [...currentRecord.boss],
      difficulty: currentRecord.difficulty,
      damage: currentRecord.damage,
      roles: roles.slice(0, 5),
      bladeType: currentRecord.bladeType,
      tailTime: currentRecord.tailTime,
    });
  }

  function addCurrentRecord() {
    if (!validateCurrentRecord()) {
      return false;
    }
    appendCurrentRecord(currentRecord.roles);
    return true;
  }

  function addNextRecord() {
    if (findDuplicateRole(currentRecord.roles)) {
      ElMessage.warning('同一个作业中不能重复选择相同角色');
      return;
    }
    if (!validateAuthorAndLink()) {
      return;
    }
    if (!addCurrentRecord()) {
      return;
    }
    resetNextRecord();
    ElMessage.success('作业已添加');
  }

  function editRecord(index: number) {
    const record = addForm.records[index];
    if (!record) {
      return;
    }
    currentRecord.stage = record.stage;
    currentRecord.boss = [...record.boss];
    currentRecord.difficulty = record.difficulty;
    currentRecord.damage = record.damage;
    currentRecord.roles = [...record.roles];
    currentRecord.bladeType = record.bladeType ?? 1;
    currentRecord.tailTime = record.tailTime ?? '';
    roleInput.value = record.roles.join(' ');
    activeRoleQuery.value = '';
    activeRoleIndex.value = -1;
    clearLineupSuggestions();
    addForm.records.splice(index, 1);
  }

  function deleteRecord(index: number) {
    addForm.records.splice(index, 1);
  }

  async function submitAllRecords() {
    if (
      findDuplicateRole(currentRecord.roles) ||
      addForm.records.some((record) => findDuplicateRole(record.roles))
    ) {
      ElMessage.warning('同一个作业中不能重复选择相同角色');
      return;
    }
    if (addForm.records.length === 0) {
      ElMessage.warning('请先将作业添加到左侧列表');
      return;
    }
    if (!validateAuthorAndLink()) {
      return;
    }
    try {
      await ElMessageBox.confirm(
        `本次只提交左侧已添加的 ${addForm.records.length} 条作业，右侧尚未添加的内容不会提交。是否继续？`,
        '确认提交',
        {
          confirmButtonText: '确认提交',
          cancelButtonText: '继续编辑',
          type: 'warning',
        },
      );
    } catch {
      return;
    }

    submitLoading.value = true;
    try {
      await createTeamApi({
        author: addForm.author.trim(),
        link: addForm.link.trim(),
        records: addForm.records.map((record) => ({
          stage: stageIdMap[record.stage] ?? Number(record.stage),
          boss: record.boss.map((boss) =>
            Number(boss.replaceAll(/\D/g, '')),
          ),
          difficulty: Number(record.difficulty),
          damage: isFixedDamageStage(record.stage)
            ? null
            : Number(record.damage),
          roles: record.roles
            .map((nickname) => findRoleOption(nickname)?.id)
            .filter((id): id is number => id !== undefined),
          blade_type: record.bladeType ?? 1,
          tail_time:
            (record.bladeType ?? 1) === 2 ? Number(record.tailTime) : null,
        })),
      });
      ElMessage.success('作业添加成功');
      options.onSubmitted();
    } catch (error) {
      console.error(error);
    } finally {
      submitLoading.value = false;
    }
  }

  onMounted(() => {
    void loadRoleOptions();
  });

  onBeforeUnmount(() => {
    clearLineupSuggestions();
  });

  return {
    activeRoleIndex,
    activeRoleQuery,
    addForm,
    addNextRecord,
    authorError,
    copyRecordRoles,
    currentRecord,
    damageError,
    deleteRecord,
    editRecord,
    getCurrentRoleForSlot,
    getCurrentRoleOptionForSlot,
    hasLineupSearch,
    hasLineupContext,
    handleAuthorBlur,
    handleAuthorInput,
    handleDamageBlur,
    handleDamageInput,
    handleLinkBlur,
    handleLinkInput,
    handleOpen,
    lineupLoading,
    lineupSuggestions,
    linkError,
    parseRoles,
    roleInput,
    roleOptions,
    roleSuggestions,
    selectDifficulty,
    selectBladeType,
    selectLineupSuggestion,
    selectRoleSuggestion,
    selectStage,
    setRoleInputRef,
    submitAllRecords,
    submitLoading,
    handleTailTimeInput,
    tailTimeError,
    validateTailTime,
    toggleBoss,
  };
}
