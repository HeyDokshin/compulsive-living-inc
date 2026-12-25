# FAQ

## Playing

**How do I switch to English?**
Open Settings, go to the fourth tab, Interface, and pick English. The Mods screen, the `F4` editor and most console messages are still in Russian.

**Where is my island saved?**
In this browser, on this device. The game saves itself every couple of minutes. Another browser, another device or a downloaded copy of the game has its own island.

**How do I back it up or move it?**
Open **My Island** and choose **Download a copy**. On the other device, open the same screen and choose **Replace from file**. Clearing the browser's site data deletes the island, so keep a copy.

**Can I have several islands?**
One at a time. A new island replaces the current one; download a copy first if you want to return to it.

**Does the game run in real time?**
Yes. The clock, the date and the seasons follow your device. You lose nothing by staying away.

**Why does the weather match my town?**
The game finds your approximate city from your IP address and uses its forecast. You can turn this off in Settings → Island.

**Can I play offline?**
Yes, with the installed app after its first launch, the macOS app or the downloaded HTML file. Without a connection the game can't fetch real weather.

**It runs slowly.**
Lower **Graphics quality** in the first tab of Settings. **Low** keeps only simple shadows and turns the effects off. **Auto** picks a level for your device. To let the game soften the picture when frames run late, turn on **Dynamic resolution** in the Graphics tab; if that is not enough, Auto then steps down a level.

## Mods

**How do I install a mod?**
Open Mods on the title screen and choose the `.zip`.

**Are mods safe?**
A mod with only data files can change content but can't run code. A mod with JavaScript runs with the same access as the game, so install those only from people you trust.

**What happens to my island if I remove a mod?**
Its data is kept in the save and comes back if you install the mod again. Download a copy of the island before big changes anyway.

**Do I need to know how to code?**
No. Items, recipes, furniture and dialogue are data. [Start modding](modding-getting-started.md) begins there.

**My mod doesn't load.**
See [Troubleshooting](modding-reference.md#troubleshooting), which explains the Russian error messages.

## Development

**Which Node.js version do I need?**
26 or newer.

**Should I make a mod or a plugin?**
A mod if you want to share it yourself. A [plugin](plugin-guide.md) if it should become part of the game.

**Why did CI reject my pull request?**
Often because of the release rule: every pull request must describe itself in a file in `changes/`. See [Contributing](contributing.md#pull-requests).

**Where do I report a problem?**
In [GitHub Issues](https://github.com/HeyDokshin/compulsive-living-inc/issues). Include the game version, your browser and the steps that lead to the problem.
