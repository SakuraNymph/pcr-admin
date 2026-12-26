<script lang="ts" setup>
import type { TeamLineupOption } from '#/api/core/team';

import { computed } from 'vue';

const props = defineProps<{
  hasSearch: boolean;
  lineups: TeamLineupOption[];
  loading: boolean;
  variant: 'inline' | 'panel';
}>();

const emit = defineEmits<{
  select: [lineup: TeamLineupOption];
}>();

const lineupColumnRows = computed(() =>
  Math.max(1, Math.ceil(props.lineups.length / 2)),
);
</script>

<template>
  <div
    v-if="
      variant === 'panel' ||
      (hasSearch && (loading || lineups.length > 0))
    "
    class="lineup-suggestions"
    :class="`lineup-suggestions--${variant}`"
  >
    <div v-if="!hasSearch" class="suggestion-empty">
      输入角色关键词后显示本月作业阵容
    </div>
    <div v-else-if="loading" class="suggestion-empty">
      正在查找本月作业阵容…
    </div>
    <div
      v-else-if="lineups.length > 0"
      class="lineup-suggestion-list"
      :style="{
        '--lineup-column-rows': lineupColumnRows,
      }"
    >
      <button
        v-for="lineup in lineups"
        :key="`${lineup.team_key}-${lineup.team_id}`"
        type="button"
        class="lineup-suggestion"
        :aria-label="lineup.roles.map((role) => role.nickname).join(' ')"
        @mousedown.prevent
        @click="emit('select', lineup)"
      >
        <span class="lineup-avatars">
          <img
            v-for="role in lineup.roles"
            :key="role.role_id"
            :src="role.image_url ?? ''"
            :alt="role.nickname ?? ''"
          />
        </span>
      </button>
    </div>
    <div v-else-if="variant === 'panel'" class="suggestion-empty">
      没有匹配的本月作业阵容
    </div>
  </div>
</template>

<style scoped>
.lineup-suggestions--inline {
  display: block;
  padding: 8px;
  margin-top: 8px;
  background: var(--pcr-bg-subtle);
  border: 1px solid var(--pcr-border);
  border-radius: var(--pcr-radius-md);
}

.lineup-suggestions--panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.lineup-suggestion-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
  max-width: 100%;
}

.lineup-suggestions--inline .lineup-suggestion-list {
  width: fit-content;
  margin: 0 auto;
}

.lineup-suggestions--panel .lineup-suggestion-list {
  flex: 1;
  align-content: start;
  width: 100%;
  min-height: 0;
  overflow-y: auto;
}

.lineup-suggestion {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  padding: 8px 10px;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.lineup-suggestion:hover {
  background: var(--pcr-bg-subtle);
}

.lineup-avatars {
  display: flex;
  flex: 1 1 auto;
  gap: 4px;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.lineup-avatars img {
  flex: 0 1 42px;
  width: 42px;
  height: 42px;
  object-fit: cover;
  border: 1px solid var(--pcr-bg-surface);
  border-radius: var(--pcr-radius-sm);
}

.lineup-suggestions--panel .lineup-avatars img {
  flex: 1 1 0;
  width: 100%;
  min-width: 0;
  max-width: 42px;
  height: auto;
  aspect-ratio: 1;
}

.suggestion-empty {
  padding: 10px;
  font-size: var(--pcr-font-size-caption);
  color: var(--pcr-text-muted);
}

.lineup-suggestions--panel .suggestion-empty {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 24px 12px;
  line-height: 1.6;
  text-align: center;
}

@media (orientation: portrait) {
  .lineup-suggestions--inline .lineup-suggestion-list {
    grid-template-rows: repeat(var(--lineup-column-rows), auto);
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-flow: column;
    column-gap: clamp(20px, 5vw, 48px);
  }

  .lineup-suggestions--inline .lineup-suggestion {
    padding: 8px 4px;
  }

  .lineup-suggestions--inline .lineup-avatars {
    gap: 2px;
    min-width: 0;
  }

  .lineup-suggestions--inline .lineup-avatars img {
    flex: 1 1 0;
    width: 100%;
    min-width: 0;
    max-width: 42px;
    height: auto;
    aspect-ratio: 1;
  }
}
</style>
