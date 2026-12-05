'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { TopHUD } from './TopHUD';
import { MealStream } from './MealStream';
import { QuickLogBar } from './QuickLogBar';
import { BottomBar } from './BottomBar';
import { BottomSheet } from './BottomSheet';
import { GoalModal } from './GoalModal';
import { SwipeableContainer } from './SwipeableContainer';

export function TactileDashboard({
  initialMeals = [],
  initialFavorites = [],
  initialGoals,
  dateParam,
  consumedCalories,
  consumedProtein,
  consumedCarbs,
  consumedFat,
  consumedSugar,
  defaultTdee = 2200,
  latestMealLoggedAt,
  yesterdayLastMealAt,
}) {
  const router = useRouter();

  // Active state
  const [meals, setMeals] = useState(initialMeals);
  const [favorites, setFavorites] = useState(initialFavorites);
  const [activeMealTarget, setActiveMealTarget] = useState('snack');
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [bottomSheetTab, setBottomSheetTab] = useState('ai');
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);

  // Track optimistic mutations so a stale router.refresh() never reverts newly logged/deleted meals
  const optimisticAddedRef = useRef(new Map());
  const optimisticDeletedRef = useRef(new Set());

  // Theme state: dark mode default, persisted in localStorage
  const [isDark, setIsDark] = useState(true);

  // Water tracking state (glasses): persisted in localStorage
  const [waterGlasses, setWaterGlasses] = useState(6);

  // Targets / Goals state (calibrated to 2,200 kcal, 155g P, 235g C, 65g F, 35g Sugar)
  const [goals, setGoals] = useState(() => {
    return initialGoals || {
      calories: defaultTdee || 2200,
      protein: 155,
      carbs: 235,
      fat: 65,
      sugar: 35,
      water: 8,
    };
  });

  // PWA install prompt state
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [canInstallPWA, setCanInstallPWA] = useState(false);

  // Clear optimistic caches when switching dates
  useEffect(() => {
    optimisticAddedRef.current.clear();
    optimisticDeletedRef.current.clear();
  }, [dateParam]);

  // Sync meals and goals if server props change
  useEffect(() => {
    const serverIds = new Set(initialMeals.map(m => m.id));
    // Clean up any optimistic additions that are now confirmed by server
    for (const id of optimisticAddedRef.current.keys()) {
      if (serverIds.has(id)) {
        optimisticAddedRef.current.delete(id);
      }
    }
    const filteredServer = initialMeals.filter(m => !optimisticDeletedRef.current.has(m.id));
    const pendingAdditions = Array.from(optimisticAddedRef.current.values());
    setMeals([...pendingAdditions, ...filteredServer]);
  }, [initialMeals]);

  useEffect(() => {
    setFavorites(initialFavorites);
  }, [initialFavorites]);

  useEffect(() => {
    if (initialGoals) {
      setGoals(initialGoals);
      try {
        localStorage.setItem('macro_goals', JSON.stringify(initialGoals));
      } catch (e) {}
    }
  }, [initialGoals]);

  // Initial client effects: theme, water, pwa, target meal by time
  useEffect(() => {
    // 1. Theme initialization
    const savedTheme = localStorage.getItem('tactile_theme');
    if (savedTheme) {
      const dark = savedTheme === 'dark';
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    } else {
      setIsDark(true);
      document.documentElement.classList.add('dark');
    }

    // 2. Water count initialization
    const dateKey = dateParam || new Date().toISOString().slice(0, 10);
    const savedWater = localStorage.getItem(`water_${dateKey}`);
    if (savedWater !== null) {
      setWaterGlasses(Number(savedWater));
    }

    // 3. Goals initialization (fallback only if server did not pass initialGoals)
    if (!initialGoals) {
      const savedGoals = localStorage.getItem('macro_goals');
      if (savedGoals) {
        try {
          setGoals(JSON.parse(savedGoals));
        } catch (e) {}
      }
    }

    // 4. Auto-select meal target by current hour
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 11) setActiveMealTarget('breakfast');
    else if (hour >= 11 && hour < 16) setActiveMealTarget('lunch');
    else if (hour >= 16 && hour < 21) setActiveMealTarget('dinner');
    else setActiveMealTarget('snack');

    // 5. PWA beforeinstallprompt capture
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setCanInstallPWA(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // 6. Service worker registration (bypass HTTP cache so updated SW purges stale v1 cache immediately)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, [dateParam]);

  // Theme toggle
  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('tactile_theme', next ? 'dark' : 'light');
  };

  // Water tracking handlers
  const handleAddWater = () => {
    const next = waterGlasses + 1;
    setWaterGlasses(next);
    const dateKey = dateParam || new Date().toISOString().slice(0, 10);
    localStorage.setItem(`water_${dateKey}`, next.toString());
  };

  const handleRemoveWater = () => {
    const next = Math.max(0, waterGlasses - 1);
    setWaterGlasses(next);
    const dateKey = dateParam || new Date().toISOString().slice(0, 10);
    localStorage.setItem(`water_${dateKey}`, next.toString());
  };

  // Goals update (persisted to both localStorage and PostgreSQL)
  const handleSaveGoals = async (newGoals) => {
    setGoals(newGoals);
    try {
      localStorage.setItem('macro_goals', JSON.stringify(newGoals));
    } catch (e) {}

    try {
      await fetch('/api/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newGoals),
      });
      router.refresh();
    } catch (err) {
      console.error('Failed to persist targets to database:', err);
    }
  };

  // PWA install trigger
  const handleInstallPWA = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setCanInstallPWA(false);
    }
    setDeferredPrompt(null);
  };

  // Meal operations
  const handleOpenLogModal = (mealType) => {
    if (mealType) setActiveMealTarget(mealType);
    setBottomSheetTab('ai');
    setIsBottomSheetOpen(true);
  };

  const handleOpenStaples = () => {
    setBottomSheetTab('staples');
    setIsBottomSheetOpen(true);
  };

  const findFavoriteForMeal = (meal) => {
    if (!meal?.name) return null;
    const normalizedName = meal.name.trim().toLowerCase();
    const roundedCals = Math.round(Number(meal.calories) || 0);
    return favorites.find(
      (f) =>
        f.name?.trim().toLowerCase() === normalizedName &&
        Math.round(Number(f.calories) || 0) === roundedCals
    );
  };

  const handleToggleFavorite = async (meal) => {
    const existing = findFavoriteForMeal(meal);
    if (existing) {
      setFavorites(prev => prev.filter(f => f.id !== existing.id));
      try {
        const res = await fetch(`/api/saved-meals/${existing.id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Failed to remove favorite');
      } catch (e) {
        console.error(e);
        setFavorites(prev => [existing, ...prev]);
      }
      return;
    }

    try {
      const res = await fetch('/api/saved-meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: meal.name,
          items: meal.items || null,
          calories: meal.calories,
          protein: meal.protein,
          carbs: meal.carbs,
          fat: meal.fat,
          sugar: meal.sugar,
          insight: meal.insight || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to save favorite');
      const data = await res.json();
      if (data.savedMeal) {
        setFavorites(prev => [data.savedMeal, ...prev]);
      }
    } catch (e) {
      console.error(e);
      alert('Failed to save meal to favorites.');
    }
  };

  const handleRemoveFavorite = async (favoriteId) => {
    const prevFavorites = favorites;
    setFavorites(prev => prev.filter(f => f.id !== favoriteId));
    try {
      const res = await fetch(`/api/saved-meals/${favoriteId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to remove favorite');
    } catch (e) {
      console.error(e);
      setFavorites(prevFavorites);
    }
  };

  const handleLogMealSuccess = (newMeal) => {
    if (!newMeal || !newMeal.id) return;
    optimisticAddedRef.current.set(newMeal.id, newMeal);
    optimisticDeletedRef.current.delete(newMeal.id);
    setMeals(prev => {
      if (prev.some(m => m.id === newMeal.id)) return prev;
      return [newMeal, ...prev];
    });
    router.refresh();
  };

  const handleQuickLogMeals = (newMeals = []) => {
    const valid = newMeals.filter((m) => m && m.id);
    if (valid.length === 0) return;
    for (const m of valid) {
      optimisticAddedRef.current.set(m.id, m);
      optimisticDeletedRef.current.delete(m.id);
    }
    setMeals((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const toAdd = valid.filter((m) => !existingIds.has(m.id));
      return [...toAdd.reverse(), ...prev];
    });
    router.refresh();
  };

  const handleUndoMeals = async (mealIds = []) => {
    for (const id of mealIds) {
      await handleDeleteMeal(id);
    }
  };

  const handleUpdateMeal = (updatedMeal) => {
    if (updatedMeal?.id && optimisticAddedRef.current.has(updatedMeal.id)) {
      optimisticAddedRef.current.set(updatedMeal.id, updatedMeal);
    }
    setMeals(prev => prev.map(m => m.id === updatedMeal.id ? updatedMeal : m));
    router.refresh();
  };

  const handleDeleteMeal = async (mealId) => {
    // Optimistic remove
    optimisticAddedRef.current.delete(mealId);
    optimisticDeletedRef.current.add(mealId);
    setMeals(prev => prev.filter(m => m.id !== mealId));
    try {
      await fetch(`/api/meals/${mealId}`, { method: 'DELETE' });
      router.refresh();
    } catch (e) {
      console.error(e);
    }
  };

  // Recompute current live values based on meals state
  const liveCalories = meals.reduce((acc, m) => acc + (m.calories || 0), 0);
  const liveProtein = meals.reduce((acc, m) => acc + (m.protein || 0), 0);
  const liveCarbs = meals.reduce((acc, m) => acc + (m.carbs || 0), 0);
  const liveFat = meals.reduce((acc, m) => acc + (m.fat || 0), 0);
  const liveSugar = meals.reduce((acc, m) => acc + (m.sugar || 0), 0);

  // Chronological meals to determine fast broken (>0g sugar)
  const sortedChronologicalMeals = [...meals].sort(
    (a, b) => new Date(a.loggedAt) - new Date(b.loggedAt)
  );
  const fastBrokenMeal = sortedChronologicalMeals.find(
    (m) => Number(m.sugar || 0) > 0
  );

  return (
    <SwipeableContainer
      currentDate={dateParam || format(new Date(), 'yyyy-MM-dd')}
      disabled={isBottomSheetOpen || isGoalModalOpen}
      className="min-h-screen bg-[#f7f5f0] dark:bg-[#0e0d0c] text-[#1c1917] dark:text-[#ede9e6] flex flex-col transition-colors pb-20"
    >
      {/* 1. Sticky Top HUD */}
      <TopHUD
        dateParam={dateParam}
        consumedCalories={liveCalories}
        calorieLimit={goals.calories}
        protein={liveProtein}
        proteinGoal={goals.protein}
        carbs={liveCarbs}
        carbsGoal={goals.carbs}
        fat={liveFat}
        fatGoal={goals.fat}
        sugar={liveSugar}
        sugarLimit={goals.sugar}
        fastingStartTime={latestMealLoggedAt}
        yesterdayLastMealAt={yesterdayLastMealAt}
        fastBrokenMeal={fastBrokenMeal}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        canInstallPWA={canInstallPWA}
        onInstallPWA={handleInstallPWA}
        onOpenGoals={() => setIsGoalModalOpen(true)}
        onSelectDate={(dateStr) => router.push(dateStr ? `/?date=${dateStr}` : '/')}
      />

      {/* 2. Middle Meal Stream (4 Accordion Bays) */}
      <main className="flex-1 max-w-md mx-auto w-full">
        <MealStream
          meals={meals}
          favorites={favorites}
          yesterdayLastMealAt={yesterdayLastMealAt}
          waterGlasses={waterGlasses}
          waterGoal={goals.water}
          onAddWater={handleAddWater}
          onRemoveWater={handleRemoveWater}
          onOpenLogModal={handleOpenLogModal}
          onDeleteMeal={handleDeleteMeal}
          onUpdateMeal={handleUpdateMeal}
          onToggleFavorite={handleToggleFavorite}
        />
      </main>

      {/* 3. Fire-and-forget Quick Log Bar */}
      <QuickLogBar
        activeMealTarget={activeMealTarget}
        dateParam={dateParam}
        onMealsLogged={handleQuickLogMeals}
        onUndoMeals={handleUndoMeals}
      />

      {/* 4. Pinned Thumb-Zone Bottom Action Bar */}
      <BottomBar
        activeMealTarget={activeMealTarget}
        onOpenLogModal={handleOpenLogModal}
        onOpenStaples={handleOpenStaples}
      />

      {/* 4. Sliding Bottom Sheet Modal (AI Natural Language + Voice/Photo + Staples Catalog + Custom) */}
      <BottomSheet
        isOpen={isBottomSheetOpen}
        onClose={() => setIsBottomSheetOpen(false)}
        initialTab={bottomSheetTab}
        targetMeal={activeMealTarget}
        dateParam={dateParam}
        favorites={favorites}
        onRemoveFavorite={handleRemoveFavorite}
        onChangeTargetMeal={setActiveMealTarget}
        onLogMealSuccess={handleLogMealSuccess}
      />

      {/* 5. Targets / Goals Modal */}
      <GoalModal
        isOpen={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        goals={goals}
        onSaveGoals={handleSaveGoals}
      />
    </SwipeableContainer>
  );
}
