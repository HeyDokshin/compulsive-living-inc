/**
 * Every page object as a fixture: specs import `test` and `expect` from here and take the pages they need,
 * e.g. `async ({ titlePage, shopCounterPage }) => …`.
 */
import { expect, test as base, type Page } from '@playwright/test'
import { BalloonsRecoveryPage } from './balloons-recovery'
import { BottlesRecoveryPage } from './bottles-recovery'
import { CalendarMonthPage } from './calendar-month'
import { CollectionBookPage } from './collection-book'
import { CollectionFishCatchPage } from './collection-fish-catch'
import { CraftingBenchPage } from './crafting-bench'
import { DailySummaryPage } from './daily-summary'
import { EconomyMarketPage } from './economy-market'
import { EconomySellPage } from './economy-sell'
import { EditorMainPage } from './editor-main'
import { EmotesWheelPage } from './emotes-wheel'
import { EngineMenuPage } from './engine-menu'
import { EventsGuestPage } from './events-guest'
import { ExpeditionsBoatPage } from './expeditions-boat'
import { ExpeditionsNotePage } from './expeditions-note'
import { FestivalsJournalPage } from './festivals-journal'
import { HouseMailboxPage } from './house-mailbox'
import { ItemsPocketsPage } from './items-pockets'
import { KitchenStovePage } from './kitchen-stove'
import { LighthouseAtlasPage } from './lighthouse-atlas'
import { MailLettersPage } from './mail-letters'
import { MinimapFullPage } from './minimap-full'
import { MuseumDeskPage } from './museum-desk'
import { PhonePhonePage } from './phone-phone'
import { PlayerChoicePage } from './player-choice'
import { ProjectsProjectPage } from './projects-project'
import { QuestsBoardPage } from './quests-board'
import { QuestsMilestonesPage } from './quests-milestones'
import { ShopCounterPage } from './shop-counter'
import { StorageChestPage } from './storage-chest'
import { StoriesJournalPage } from './stories-journal'
import { TitlePage } from './title'
import { VillagersTalkPage } from './villagers-talk'
import { WardrobeEditorPage } from './wardrobe-editor'
import { WorkshopsGalleryPage } from './workshops-gallery'
import { WorkshopsStudioPage } from './workshops-studio'

export interface Pages {
  balloonsRecoveryPage: BalloonsRecoveryPage
  bottlesRecoveryPage: BottlesRecoveryPage
  calendarMonthPage: CalendarMonthPage
  collectionBookPage: CollectionBookPage
  collectionFishCatchPage: CollectionFishCatchPage
  craftingBenchPage: CraftingBenchPage
  dailySummaryPage: DailySummaryPage
  economyMarketPage: EconomyMarketPage
  economySellPage: EconomySellPage
  editorMainPage: EditorMainPage
  emotesWheelPage: EmotesWheelPage
  engineMenuPage: EngineMenuPage
  eventsGuestPage: EventsGuestPage
  expeditionsBoatPage: ExpeditionsBoatPage
  expeditionsNotePage: ExpeditionsNotePage
  festivalsJournalPage: FestivalsJournalPage
  houseMailboxPage: HouseMailboxPage
  itemsPocketsPage: ItemsPocketsPage
  kitchenStovePage: KitchenStovePage
  lighthouseAtlasPage: LighthouseAtlasPage
  mailLettersPage: MailLettersPage
  minimapFullPage: MinimapFullPage
  museumDeskPage: MuseumDeskPage
  phonePhonePage: PhonePhonePage
  playerChoicePage: PlayerChoicePage
  projectsProjectPage: ProjectsProjectPage
  questsBoardPage: QuestsBoardPage
  questsMilestonesPage: QuestsMilestonesPage
  shopCounterPage: ShopCounterPage
  storageChestPage: StorageChestPage
  storiesJournalPage: StoriesJournalPage
  titlePage: TitlePage
  villagersTalkPage: VillagersTalkPage
  wardrobeEditorPage: WardrobeEditorPage
  workshopsGalleryPage: WorkshopsGalleryPage
  workshopsStudioPage: WorkshopsStudioPage
}

const make =
  <T>(Of: new (page: Page) => T) =>
  async ({ page }: { page: Page }, use: (it: T) => Promise<void>): Promise<void> => {
    await use(new Of(page))
  }

export const test = base.extend<Pages>({
  balloonsRecoveryPage: make(BalloonsRecoveryPage),
  bottlesRecoveryPage: make(BottlesRecoveryPage),
  calendarMonthPage: make(CalendarMonthPage),
  collectionBookPage: make(CollectionBookPage),
  collectionFishCatchPage: make(CollectionFishCatchPage),
  craftingBenchPage: make(CraftingBenchPage),
  dailySummaryPage: make(DailySummaryPage),
  economyMarketPage: make(EconomyMarketPage),
  economySellPage: make(EconomySellPage),
  editorMainPage: make(EditorMainPage),
  emotesWheelPage: make(EmotesWheelPage),
  engineMenuPage: make(EngineMenuPage),
  eventsGuestPage: make(EventsGuestPage),
  expeditionsBoatPage: make(ExpeditionsBoatPage),
  expeditionsNotePage: make(ExpeditionsNotePage),
  festivalsJournalPage: make(FestivalsJournalPage),
  houseMailboxPage: make(HouseMailboxPage),
  itemsPocketsPage: make(ItemsPocketsPage),
  kitchenStovePage: make(KitchenStovePage),
  lighthouseAtlasPage: make(LighthouseAtlasPage),
  mailLettersPage: make(MailLettersPage),
  minimapFullPage: make(MinimapFullPage),
  museumDeskPage: make(MuseumDeskPage),
  phonePhonePage: make(PhonePhonePage),
  playerChoicePage: make(PlayerChoicePage),
  projectsProjectPage: make(ProjectsProjectPage),
  questsBoardPage: make(QuestsBoardPage),
  questsMilestonesPage: make(QuestsMilestonesPage),
  shopCounterPage: make(ShopCounterPage),
  storageChestPage: make(StorageChestPage),
  storiesJournalPage: make(StoriesJournalPage),
  titlePage: make(TitlePage),
  villagersTalkPage: make(VillagersTalkPage),
  wardrobeEditorPage: make(WardrobeEditorPage),
  workshopsGalleryPage: make(WorkshopsGalleryPage),
  workshopsStudioPage: make(WorkshopsStudioPage),
})

export { expect }
