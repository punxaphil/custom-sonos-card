# Sonos Card

Sonos Card for Home Assistant UI with a focus on managing multiple media players!

<!-- //#ONLY_SONOS_CARD_START -->

This card is nearly identical to the [Maxi Media Player](https://github.com/punxaphil/maxi-media-player), but is optimized for Sonos players. It will, by default, automatically discover all Sonos players in your Home Assistant instance. It also includes some Sonos specific features like queue management and sleep timer.

<!-- //#ONLY_SONOS_CARD_END -->
<!-- //#ONLY_SONOS_CARD
This card, Maxi Media Player, is a generalisation of the [Sonos Card](https://github.com/punxaphil/custom-sonos-card), and its aim is to work with all media players supported by Home Assistant. In contrast to the Sonos Card, it will not automatically discover your media players, but you will have to specify which ones to use in the configuration. #NO_REPLACE_ON_THIS_LINE
--> <!-- //#ONLY_SONOS_CARD -->

## Features:

- Group/Ungroup speakers
- Control multiple speakers
- Play favorites from list
- Favorites section
- Control individual volumes in a group
- Artwork background
- Possibility to override artwork
- Shuffle and repeat mode
- Autoplay toggle in the queue header (Music Assistant)
- Theming
- Configurable styling
- Dynamic volume level slider
- Track progress bar
- Show, play and rearrange tracks in play queue (Sonos and Music Assistant)
- Set and clear sleep timer (Sonos)
- Search for music via Music Assistant

and more!

![player.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/player.png)
![media_browser.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/media_browser.png)
![groups.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/groups.png)
![grouping.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/grouping.png)
![volumes.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/volumes.png)
![queue.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/queue.png) <!-- //#ONLY_SONOS_CARD -->
![search.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/search.png)

## Support the project

Do you like the Sonos Card? Support the project with a coffee ☕️

[![BMC](https://www.buymeacoffee.com/assets/img/custom_images/white_img.png)](https://www.buymeacoffee.com/punxaphil)

# Installation

Requires Home Assistant 2026.10 or later.

## With HACS (recommended)

Recommended way of installing this card is with HACS [Home Assistant Community Store](https://hacs.xyz/).

## Without HACS

1. Download this file: custom-sonos-card.js
1. Add this file into your <config>/www folder
1. On your dashboard click on the icon at the right top corner then on Edit dashboard
1. Click again on that icon and then on Manage resources
1. Click on Add resource
1. Copy and paste this: /local/custom-sonos-card.js?v=1
1. Click on JavaScript Module then Create
1. Go back and refresh your page
1. You can now click on Add card in the bottom right corner and search for Maxi Media Player
1. After any update of the file you will have to edit /local/custom-sonos-card.js?v=1 and change the version to any higher number

## Usage

### Individual sections

By default, all sections of the card is available, and you can jump between them in the footer of the card.

However, you can also select individual sections to enable. Use this if you want to show the different sections next to
each other (by adding multiple instances of the card with different sections enabled).

By using the section configuration you can utilise the full power of Home Assistant's layout capabilities and also drag in other cards in your Dashboard view.

<!-- //#ONLY_SONOS_CARD_START -->

```yaml
sections: # Choose which sections to show in the card. Available sections are:
  - volumes
  - groups
  - grouping
  - media browser
  - player
  - queue
  - search
```

<!-- //#ONLY_SONOS_CARD_END -->
<!-- //#ONLY_SONOS_CARD
```yaml
sections: # Choose which sections to show in the card. Available sections are:
  - volumes
  - groups
  - grouping
  - media browser
  - player
  - queue # Sonos or Music Assistant
  - search # Music Assistant
```
--> <!-- //#ONLY_SONOS_CARD -->

### Configuration

Use the Visual Editor in Home Assistant to configure the card. Most options are available there.

### Configuration in YAML

<!-- //#ONLY_SONOS_CARD
```yaml
type: custom:maxi-media-player
entities: # Required unless you specify entityPlatform
  - media_player.kitchen_player
  - media_player.hallway_player
  - media_player.bedroom_player
  - media_player.livingroom_player
excludeItemsInEntitiesList: true # Will invert the selection in the `entities` list, so that all players that are not in the list will be used.
entityPlatform: sonos # will select all entities for this platform. Will override the `entities` list if set.
# In the visual editor, the "Use Music Assistant" toggle sets entityPlatform: music_assistant
```
--> <!-- //#ONLY_SONOS_CARD -->
<!-- //#ONLY_SONOS_CARD_START -->

```yaml
type: custom:sonos-card
entities: # Entities are automatically discovered if you don't supply this setting. You can also use this sort your entities in a specific order (instead of alphabetically).
  - media_player.sonos_kitchen
  - media_player.sonos_hallway
  - media_player.sonos_bedroom
  - media_player.sonos_livingroom
excludeItemsInEntitiesList: true # Will invert the selection in the `entities` list, so that all players that are not in the list will be used.
showNonSonosPlayers: true # default is false, which means only Sonos players will be shown.
```

<!-- //#ONLY_SONOS_CARD_END -->

### Common Configuration

```yaml
title: ''
sections: # see explanation further up
  - media browser
  - player
baseFontSize: 1.5 # default is 1. Unit is 'rem'. Use this to change the base font size for the entire card.
doNotRememberSelectedPlayer: true # default is false. If set to true, the selected player will not be remembered in URL hash or session storage.
entityId: media_player.bedroom # Forces this player to be the selected one on loading the card (overrides url param etc)
entityName: # Optional player name parts, in display order (Home Assistant 2026.4+).
  - type: area
  - type: entity
entityNameRegexToReplace: ' PLAYER' # Regex pattern to replace parts of the entity names
entityNameReplacement: ''
fontFamily: 'Roboto, sans-serif' # Use this to change the font family for the entire card.
footerHeight: 4 # default is 5. Unit is 'rem'. Use this to change the height of the footer.
heightPercentage: 75 # default is 100. Use this to change the height of the card. Set to 'auto' to make the card height adjust to the content.
listItemHeight: 3 # default is built-in height. Unit is 'rem'. Use this to change the height of list items (e.g., media browser rows, queue rows).
mediaTitleRegexToReplace: '.wav?.*' # Regex pattern to replace parts of the media title
mediaTitleReplacement: ' radio' # Replacement for the media title regex pattern
minWidth: 10 # default is 20. Unit is 'rem'. Use this to change the minimum width of the card.
sectionButtonIconSize: 5 # Set the size of section button icons in rem units (e.g., 5 for 5rem)
sectionButtonIcons: # customize icons for the section buttons
  player: mdi:ab-testing
  mediaBrowser: mdi:star-box-multiple
  groups: mdi:multicast
  grouping: mdi:group
  volumes: mdi:volume-high
startSection: groups # default is player. Use this to set the default section to show.
storePlayerInSessionStorage: true # default is false. If set to true, the active player will be stored in the session storage instead of URL hash.
widthPercentage: 75 # default is 100. Use this to change the width of the card.
allowGroupMembersOutsideOfEntities: true # default is false. For group players that are not a member of their own group (e.g. Music Assistant sync groups), show their members in the volumes and grouping sections even if the members are not in the `entities` list. Keep the group player selectable even when its members are also listed in `entities`.
allowPlayerVolumeEntityOutsideOfGroup: true # default is false. Will allow the playerVolumeEntityId to be outside the group of the selected player.
dynamicVolumeSlider: true # default is false. See more in section further down.
dynamicVolumeSliderMax: 40 # default is 30. Use this to change the max value for the dynamic volume slider.
dynamicVolumeSliderThreshold: 30 # default is 20. Use this to change the threshold for the dynamic volume slider.
volumeSliderHeight: 1.2 # default is built-in slider height. Unit is 'rem'. Global slider height for all volume components.
entitiesToIgnoreVolumeLevelFor: # default is empty. Use this if you want to ignore volume level for certain players in the player section. Useful if you have a main device with fixed volume.
  - media_player.my_sonos_port_device
entityPlatform: music_assistant # default is empty.
musicAssistantUsername: Admin # default is the signed-in Home Assistant user name. Music Assistant 2.11 stores favorites per user, so the card reads favorites and search results as this Music Assistant user. Set it when your Music Assistant username differs from your Home Assistant user name, or when several people share one dashboard and should see one person's favorites. If the user does not exist in Music Assistant, the card falls back to the integration's service account.
predefinedGroups: # defaults to empty. More advanced features in separate section further down.
  - name: Inside
    volume: 15 # If you want to set the volume of all speakers when grouping
    unmuteWhenGrouped: true # If you want to unmute all speakers when grouping
    entities:
      - media_player.bedroom
      - media_player.hall
  - name: Kitchen&Hall
    media: Legendary # If you want to start playing a specific favorite when grouping
    entities: # Use below format if you want to set the volume of the speakers when grouping
      - player: media_player.kitchen
        volume: 10
      - player: media_player.hall
        volume: 5
  - name: All (except TV)
    excludeItemsInEntitiesList: true # Invert entities selection, so that all players will be grouped except those in the entities list
    entities:
      - media_player.tv
  - name: Quiet Evening
    tapAction: # Use a Home Assistant tap action, e.g. to run a script, instead of letting the card group the players
      action: perform-action
      perform_action: script.quiet_evening
    entities: # Still used to show the group name when these players are grouped
      - media_player.kitchen
      - media_player.hall
  # below advanced settings for predefined groups fully depend on what features your device supports
  - name: Party Mode # Example with device-specific settings
    bass: 10 # Set bass level (-10 to 10)
    treble: -2 # Set treble level (-10 to 10)
    loudness: true # Enable/disable loudness
    entities:
      - media_player.living_room
      - media_player.kitchen
  - name: Podcast Mode
    bass: -5
    loudness: false
    speechEnhancement: true # Enable speech enhancement (soundbars only)
    nightSound: true # Enable night sound mode (soundbars only)
    entities:
      - media_player.living_room
  - name: All with Crossfade
    crossfade: true # Enable/disable crossfade between tracks
    touchControls: true # Enable/disable touch controls
    statusLight: false # Enable/disable status light
    entities:
      - media_player.bedroom
      - media_player.hall
```

### Predefined group tap action

By default, tapping a predefined group button lets the card group the players and apply the group's settings (volumes, media, bass/treble and so on). With `tapAction` you can instead run any [Home Assistant tap action](https://www.home-assistant.io/dashboards/actions/) when the button is tapped — for example a script that does the grouping for you.

This is useful when grouping many players takes a while. The card applies group volumes after the players have joined, so if you leave the app (or the dashboard) while a large group is still joining, those volume changes can be missed. A script runs to completion inside Home Assistant, even if you close the app right after tapping the button.

The `tapAction` value is a standard Home Assistant action object — the same format as `tap_action` on other cards. In the visual editor you can pick it with the action selector (perform-action, navigate and url are offered); in YAML you can use the full action format, including `confirmation`, `target` and `data`.

Example card configuration:

```yaml
type: custom:sonos-card
predefinedGroups:
  - name: Quiet Evening
    tapAction:
      action: perform-action
      perform_action: script.quiet_evening
    entities:
      - media_player.kitchen
      - media_player.hall
      - media_player.bedroom
```

And the matching script in Home Assistant. This is the `scripts.yaml` form; if you create the script in the script editor instead, name it "Quiet Evening" (so it becomes `script.quiet_evening`) and paste only the `alias`/`sequence` part — the editor does not want the `quiet_evening:` wrapper:

```yaml
quiet_evening:
  alias: Quiet Evening
  sequence:
    # Group hall and bedroom with the kitchen player (the group coordinator).
    # Joining can take several seconds with many players — the script keeps
    # running in Home Assistant even if the app is closed meanwhile.
    - action: media_player.join
      target:
        entity_id: media_player.kitchen
      data:
        group_members:
          - media_player.hall
          - media_player.bedroom
    # Set a volume per player after grouping. volume_level is 0.0–1.0,
    # so 0.10 is 10%.
    - action: media_player.volume_set
      target:
        entity_id: media_player.kitchen
      data:
        volume_level: 0.10
    - action: media_player.volume_set
      target:
        entity_id: media_player.hall
      data:
        volume_level: 0.05
    - action: media_player.volume_set
      target:
        entity_id: media_player.bedroom
      data:
        volume_level: 0.05
```

Notes:

- `entities` is still required even when `tapAction` is set. The card uses it to recognise the group and show the group name when those players are grouped, and a group without any valid entities is not shown at all. Keep the list in sync with the players your script groups.
- Without `tapAction`, the button groups the players exactly as before — nothing changes for existing configurations.
- When `tapAction` is set, the card does none of its own grouping for that button: group settings like `volume`, `media` or `bass` on the same group are not applied by the card. Put everything you want done into the script instead.
- A confirmation prompt can be added in YAML, just like on other cards:

  ```yaml
  tapAction:
    action: perform-action
    perform_action: script.party_mode
    confirmation:
      text: Group all players and turn it up?
  ```

- Other actions work too, for example navigating to another dashboard view or opening a URL:

  ```yaml
  tapAction:
    action: navigate
    navigation_path: /lovelace/music
  ```

### Player name parts

Use `entityName` to choose which parts of each player's name are displayed. This uses Home Assistant's native name formatter and selector, just like standard HA cards, and is available in the visual editor under **Common → Entities**.

For example, display only the assigned area:

```yaml
entityName:
  type: area
```

Or combine the area and entity name, with an optional separator and the parts in your chosen order:

```yaml
entityName:
  - type: area
  - type: text
    text: '·'
  - type: entity
```

Supported parts follow Home Assistant's name selector: `area`, `floor`, `parent_device`, `device`, `entity`, and custom `text`. A single part, an ordered list of parts, or a custom string can be supplied. Area names honor entity-level area overrides before the device's area; they are not inferred from entity IDs.

Use `device` for the device name and `entity` for the entity-specific name. The entity-specific part may be empty for a device's main entity; select `device` too if you want its name included.

To supply a custom name instead of composed parts:

```yaml
entityName: My speaker
```

The setting applies to player headers, volume sliders, group/grouping labels, and predefined-group volume labels in the editor. Leave it unset to retain the existing default naming behavior. On older Home Assistant versions or while the native formatter is unavailable, names fall back to the existing friendly-name behavior and the visual editor hides this setting.

The existing `entityNameRegexToReplace` and `entityNameReplacement` options apply **after** the selected parts are formatted. For area-only names, remove any old device-name stripping regex you no longer need. If a configured name produces no visible text (for example, the player has no area or the regex removes the entire result), the card uses its unmodified default name, or its entity ID if no default name is available.

### Player Configuration

```yaml
player:
  hideHeader: true # default is false. Hides the player header (entity name, song, album, progress).
  artwork:
    hide: true # default is false. Hides the artwork in the player section.
    borderRadius: 10 # default is 0. Adds a border radius to the player artwork in pixels.
    hostname: http://192.168.0.59:8123 # default is ''. Usually not needed, but depending on your setup your device might not be able to access the artwork on the default host. One example where it could be needed is if you cast the dashboard with Google Cast.
    minHeight: 10 # default is 5. Use this to change the minimum height of the artwork in the player section. Unit is in rem.
    fallback: https://cdn-icons-png.flaticon.com/512/651/651717.png # Override default fallback artwork image if artwork is missing for the currently selected media.
    asBackground: # default is false. Shows the artwork as background for the player section. Use `asBackground: true` for defaults, or an object with any of these options:
      blur: 10 # default is 0 (no blur). Adds a blur effect to the background artwork and shows the normal artwork on top. Higher values = more blur. Creates a modern look similar to Apple Music.
      overlayColor: 'rgba(0,0,0, 0.3)' # Sets the background overlay color for controls and header.
      overlayOpacity: 0.7 # default is 0.9. Adjusts the opacity of the header and controls background. Range 0-1.
      overlayCoverCard: true # default is false. The header and controls background overlay covers the whole card instead of floating boxes.
      extendToFooter: true # default is false. The artwork background continues behind the footer menu and its section buttons.
  fastForwardAndRewindStepSizeSeconds: 60 # default is 15 seconds
  labelWhenNoMediaIsSelected: 'No media selected'
    overrides: # Show your own selected artwork if certain rules match. These rules will also apply to favorites in the media browser section when applicable.
      - mediaTitleEquals: TV
        imageUrl: https://cdn-icons-png.flaticon.com/512/716/716429.png
        sizePercentage: 40
      - mediaContentIdEquals: 'x-htastream:RINCON_949F3EC2E15B01400:spdif'
        imageUrl: https://cdn-icons-png.flaticon.com/512/4108/4108783.png
      - mediaTitleEquals: p4malmo-aac-192
        imageUrl: >-
          https://mytuner.global.ssl.fastly.net/media/tvos_radios/2BDTPrpMbn_cTdteqo.jpg
      - mediaArtistEquals: Metallica
        imageUrl: >-
          https://mytuner.global.ssl.fastly.net/media/tvos_radios/2BDTPrpMbn_cTdteqo.jpg
      - mediaAlbumNameEquals: 'Master of Puppets'
        imageUrl: >-
          https://mytuner.global.ssl.fastly.net/media/tvos_radios/2BDTPrpMbn_cTdteqo.jpg
      - mediaChannelEquals: 'Sky Radio Smooth Hits'
        imageUrl: https://cdn-icons-png.flaticon.com/512/4108/4108794.png
      - mediaTitleRegexp: ^NRK # Use regexp to match multiple titles, e.g. NRK P1, NRK P2, NRK P3
        imageUrl: https://upload.wikimedia.org/wikipedia/commons/thumb/0/0f/NRK_logo.svg/200px-NRK_logo.svg.png
        sizePercentage: 50
      - mediaArtistRegexp: '.*Radio.*' # Regexp matching any artist containing "Radio"
        imageUrl: https://cdn-icons-png.flaticon.com/512/3659/3659784.png
      - mediaAlbumNameRegexp: 'Greatest.*Hits' # Regexp matching album names like "Greatest Hits", "Greatest Love Hits"
        imageUrl: https://cdn-icons-png.flaticon.com/512/3844/3844724.png
      - mediaContentIdRegexp: 'spotify:.*' # Regexp matching Spotify content IDs
        imageUrl: https://cdn-icons-png.flaticon.com/512/174/174872.png
      - mediaChannelRegexp: '^P[1-4]$' # Regexp matching channels P1, P2, P3, P4
        imageUrl: https://cdn-icons-png.flaticon.com/512/2995/2995101.png
      - appNameEquals: 'YouTube' # Matches app_name attribute (e.g. Nvidia Shield apps)
        imageUrl: https://cdn-icons-png.flaticon.com/512/174/174883.png
      - sourceEquals: 'Netflix' # Matches source attribute
        imageUrl: https://cdn-icons-png.flaticon.com/512/732/732228.png
      - appIdEquals: '111299001912' # Matches app_id attribute (e.g. Samsung Tizen TV apps)
        imageUrl: https://cdn-icons-png.flaticon.com/512/174/174883.png
      - appNameRegexp: '.*Plex.*' # Regexp matching app names containing "Plex"
        imageUrl: https://cdn-icons-png.flaticon.com/512/174/174868.png
      - sourceRegexp: 'HDMI.*' # Regexp matching sources starting with "HDMI"
        imageUrl: https://cdn-icons-png.flaticon.com/512/2995/2995101.png
      - appIdRegexp: 'com\\.google\\..*' # Regexp matching Google app IDs
        imageUrl: https://cdn-icons-png.flaticon.com/512/2991/2991148.png
      - ifMissing: true # ifMissing will only be used if none of the "Equals" or "Regexp" overrides above resulted in a match
        imageUrl: https://cdn-icons-png.flaticon.com/512/651/651758.png
      - mediaTitleEquals: 'My Radio Station' # imageUrl supports templates
        imageUrl: '{{ states("sensor.my_cover_image_entity") }}'
  controlsColor: pink # Overrides all player control icons. Defaults to primary for play/pause and secondary text color for the other controls.
  controlsLargeIcons: true # default is false. Makes the player control icons larger.
  controlsMargin: '0 3rem' # default is '0.25rem'. Use this to change the margin around the player controls area.
  headerEntityFontSize: 0.8 # default is 1. Unit is 'rem'. Use this to change the font size of the entity name in the player header.
  headerSongFontSize: 1.2 # default is 1.15. Unit is 'rem'. Use this to change the font size of the song title in the player header.
  hideArtistAlbum: true # default is false. Hides the artist/album text in the player header.
  hideControlFavoriteButton: true # default is false, hides player control favorite/heart button. Note: only applicable if using Music Assistant.
  hideControlNextTrackButton: true # default is false, hides player control next track button.
  hideControlPowerButton: true # default is false, hides player control power button if media player TURN_ON feature is enabled.  This setting does nothing if media player TURN_ON feature is not supported.
  hideControlPrevTrackButton: true # default is false, hides player control previous track button.
  hideControlRepeatButton: true # default is false, hides player control track repeat mode button.
  hideControlShuffleButton: true # default is false, hides player control track shuffle mode button.
  hideControls: true # default is false. Hides the player controls (play/pause, next, prev, volume, etc.).
  hideEntityName: true # default is false. Hides the entity/group name in the player header.
  hidePlaylist: true # default is false. Will hide the playlist name in the player section.
  hideVolume: true # default is false. Hides the entire volume component in the player.
  hideVolumeMuteButton: true # default is false. Hides the mute/unmute button in the player.
  hideVolumePercentage: true # default is false. Hides the volume percentage display in the player.
  volumeMuteButtonSize: 2 # default is 2.5. Unit is 'rem'. Use this to change the size of the mute button in the player.
  volumeSliderHeight: 0.5 # Unit is 'rem'. Overrides the global volumeSliderHeight for the player section slider only.
  volumeEntityId: media_player.bedroom # default is empty. Use this to control the volume of another player in the player section. Entity ID must the selected player or part of the selected player's group, otherwise it will not be controlled.
  showAudioInputFormat: true # default is false. Will show the audio input format (e.g. Dolby Digital) in the player section if available. By default, it will only show if the input format in the volumes section.
  showBrowseMediaButton: true # default is false. Will show the browse media button in the player section.
  showChannel: true # default is false. Will show the channel (if available) in the player section. This can for instance be the radio station name.
  showFastForwardAndRewindButtons: true # default is false, shows fast-forward and rewind buttons
  showSource: true # default is false. Will show the source (if available) in the player section.
  showVolumeUpAndDownButtons: true # default is false, shows buttons for increasing and decreasing volume in the player, volumes and grouping sections
  volumeStepSize: 1 # Use this to change the step size when using volume up/down. Default is to use the step size of Home Assistant's media player integration. Overrides the top-level volumeStepSize if both are set.
  stopInsteadOfPause: true # default is false. Will show the stop button instead of the pause button when media is playing.
```

### Media Browser Configuration

```yaml
mediaBrowser:
  hideHeader: true # default is false. Hides the header of the media browser section (title and navigation buttons).
  hideActivePlayerName: true # default is false. Hides the current player/group name in the media browser header.
  hideItems: # Blacklist: hide specific top-level items in the media browser. Case-insensitive. Ignored if showOnlyItems is set.
    - Radio Browser
    - Audiobooks
    - My media
    - AI Generated Images
  itemsPerRow: 1 # default is 4. Use this to show items as list. Applies to both favorites and media browser.
  onlyFavorites: true # default is false. Hides the media browser button, showing only favorites.
  twoLineItems: true # default is false. Shows browse and favorites items in two lines (title and artist, parsed from "Artist - Title" track and album titles) with larger thumbnails, like search.twoLineItems. Home Assistant browse data has no artist field, so items without the artist in the title show no artist line. Playlist and artist titles are never split.
  showProvider: true # default is false. Shows which music provider each browse and favorites item comes from, when the item id carries it (e.g. spotify://). Library items have no provider to show.
  startPage: # Optional start page: the folder the media browser opens on, in the same form as shortcut below. When set, it wins over the start page saved with the "Set as start page" button in the UI (that button is then hidden). media_content_id and media_content_type are required.
    media_content_id: 'spotify://8fb1de564ba7e4c8c4561860574c83b9' # Required: The content ID of the folder
    media_content_type: 'spotify://library' # Required: The content type
    name: 'My Spotify' # Shown as the header title
  shortcut: # Optional shortcut button for quick access to a specific folder in the media browser. media_content_id, media_content_type, and name are required.
    media_content_id: 'media-source://spotify/library/made-for-you' # Required: The content ID of the folder
    media_content_type: 'spotify://library' # Required: The content type
    icon: 'mdi:spotify' # Optional: Icon for the shortcut button (default is bookmark icon)
    name: 'Made for You' # Required: Tooltip/name for the shortcut button
  showOnlyItems: # Whitelist: show only these top-level items in the media browser. Case-insensitive. Takes precedence over hideItems.
    - Playlists
    - Radio stations
    - Podcasts
  favorites: # Settings specific to the favorites view within media browser
    title: My favorites # default is 'Favorites'. Use this to change the title for the favorites view.
    customFavorites: # Read more in 'Custom Favorites' section below
      media_player.tv: # set this to 'all' to show the custom favorite for all players
        - title: TV # Must match the name of the source (unless you specify media_content_id/type as shown below)
          thumbnail: https://cdn-icons-png.flaticon.com/512/716/716429.png
      all:
        - title: BBC
          media_content_id: media-source://radio_browser/98adecf7-2683-4408-9be7-02d3f9098eb8
          media_content_type: music
          thumbnail: http://cdn-profiles.tunein.com/s24948/images/logoq.jpg?t=1
          contentIdRegexpForUseAs: .*radio-name.* # Optional: Use this regular expression, matched against the active player's media_content_id attribute, to decide when useTitleAsMediaTitle and useThumbnailAsArtwork should apply, especially when media_content_id changes between plays
          useTitleAsMediaTitle: true # Optional: use this favorite's title as the player media title when playing. Useful for streams that show a URL instead of a name.
          useThumbnailAsArtwork: true # Optional: use this favorite's thumbnail as the player artwork when playing. Avoids having to duplicate config in artwork overrides.
    customThumbnails:
      Voyage: https://i.scdn.co/image/ab67706f000000027b2e7ee752dc222ff2fd466f
    customThumbnailsIfMissing:
      Ed Sheeran Radio: https://i.scdn.co/image/ab6761610000e5eb4d2f80ceffc6c70a432ccd7c
      Legendary: https://i.scdn.co/image/ab67706f000000027b2e7ee752dc222ff2fd466f
      fallback: https://cdn-icons-png.flaticon.com/512/651/651717.png # will use this if thumbnail is missing and none of the above matches. Defaults to image of music notes.
    exclude: # will compare both against title and media_content_id
      - My Favorite Album # Hide specific title
      - Christmas # Hide any titles matching 'Christmas'
      - radio_browser # Hide any radio stations from radio_browser (since their media_content_id contains this string)
    hideTitleForThumbnailIcons: true # default is false. Only makes a difference if itemsPerRow > 1. Will hide title for thumbnail artworks.
    iconBorder: 1px solid white # default is none. Use this to add a border to favorites icons.
    iconMarginPercentage: 2 # default is 1. Percentage of margin around the icon button.
    iconPadding: 0.25 # default is 0.75. Unit is 'rem'. Use this to change the padding around favorites icon artwork.
    iconTitleBackgroundColor: blue # default is card background with opacity. Use this to change the background color of favorites icon titles.
    iconTitleColor: red # default is theme text color. Use this to change the color of favorites icon titles.
    numberToShow: 10 # Use this to limit the amount of favorites to show.
    expandOnTap: true # default is false. By default tapping a favorite plays it directly. Set to true to instead open expandable favorites (Music Assistant playlists, albums and artists) in the media browser, where you can see the tracks and start from a specific one.
    sortByType: true # default is false. Groups favorites by type (e.g. radio, playlist, album) with type headers in both grid and list layouts.
    typeColor: blue # default is theme text color. Color for type headers when sortByType is enabled.
    typeFontSize: 18px # default is inherited. Font size for type headers.
    typeFontWeight: normal # default is bold. Font weight for type headers.
    typeMarginBottom: 6px # default is none. Bottom margin for type headers.
    topItems: # Show these favorites at the top of the list
      - Legendary
      - Country Rocks
      - Kacey Musgraves Radio
```

### Groups Configuration

```yaml
groups:
  title: ''
  backgroundColor: '#2a2a2a' # Default background color for all group buttons.
  buttonWidth: 10 # default is full width. Unit is 'rem'. Use this to change the width of the groups list.
  compact: true # default is false. Makes the groups section more compact.
  hideCurrentTrack: true # default is false, which means song/track info for groups will be shown
  itemMargin: '5px' # default is '1rem'. Use this to change the margin around groups list items.
  selectedBackgroundColor: '#594127' # Overrides backgroundColor for the selected group.
  speakersFontSize: 1.2 # default is 1.1. Unit is 'em'. Use this to change the font size of the speakers name.
  titleFontSize: 1 # default is 0.9. Unit is 'em'. Use this to change the font size of the track title.
```

### Grouping Configuration

```yaml
grouping:
  title: ''
  compact: true # default is false. Makes the grouping section more compact.
  dontSwitchPlayer: true # default is false. Will not switch to another player if main player is ungrouped.
  buttonColor: black # Overrides grouping button backgrounds. Defaults to primary for select all, error for select none, and accent for predefined groups.
  buttonFontSize: 1.2 # default is 1. Unit is 'em'. Use this to change the font size of grouping buttons.
  buttonIcons: # Use this to set custom icons for the grouping buttons.
    predefinedGroup: mdi:account-group # default is mdi:speaker-multiple
    joinAll: mdi:account-multiple # default is mdi:checkbox-multiple-marked-outline
    unJoinAll: mdi:account-remove # default is mdi:minus-box-multiple-outline
  disableMainSpeakers: true # default is false. Disables (greys out) any speaker that is currently the main speaker of a multi-speaker group.
  dontSortMembersOnTop: true # default is false. Will not sort members of the selected player on top of the list in the grouping section.
  hideUngroupAllButtons: true # default is false. Hides the join all/unjoin all buttons in the grouping section.
  hideVolumes: true # default is false. Hides the volume sliders in the grouping section.
  skipApplyButton: true # default is false. Will skip the apply button when grouping.
  showCustomIcons: false # default is true. Set to false to hide entity custom icons in the grouping section.
```

If a player entity has a custom icon set in Home Assistant (Settings → Devices & services → entity → icon), that icon is shown next to the checkbox in the grouping section. Players without a custom icon only show the checkbox circle.


### Volumes Configuration

```yaml
volumes:
  title: '' # default is empty. Use this to change the title for the volumes section.
  additionalControlsFontSize: 0.9 # default is 0.75. Unit is 'em'. Font size for additional controls (e.g., Bass, Treble, Audio delay).
  hideCogwheel: true # default is false. Will hide the cogwheel for the volumes section.
  hideActivePlayerName: true # default is false. Hides the current player/group name from the All label.
  labelForAllSlider: 'All volumes' # default is 'All'. Use this to change the label for the all volumes slider.
adjustVolumeRelativeToMainPlayer: true # default is false, which means all players will be set to the same volume as the main player. If set to true, volume will be adjusted relative to the main player in the group.
changeVolumeOnSlide: true # default is false. If set to true, volume will be changed while sliding the volume slider. If false, volume will only be changed when releasing the slider.
inverseGroupMuteState: true # default is false, which means that only if all players are muted, mute icon shows as 'muted'. If set to true, mute icon will show as 'muted' if any player is muted.
volumeStepSize: 1 # Use this to change the step size when using volume up/down. Default is to use the step size of Home Assistant's media player integration. Can also be set under player: (next to showVolumeUpAndDownButtons); if both are set, player.volumeStepSize wins.
```

The volumes section lists the members of the selected player's group. Some group players do not expose their members to Home Assistant, for example Google Cast speaker groups, so only the group itself is shown. In that case, use the grouping section for individual volume control instead: it lists all entities from the card configuration with a volume slider each, so add the individual speakers to `entities` and include `grouping` in `sections`.

### Queue Configuration

```yaml
queue:
  title: Songs # default is 'Play Queue'. Use this to change the title for the queue section.
  hideActivePlayerName: true # default is false. Hides the current player/group name in the queue header.
  itemBackgroundColor: '#ff0000' # Use this to set a custom background color for queue items.
  itemTextColor: '#ffffff' # Use this to set a custom text color for queue items.
  selectedItemBackgroundColor: '#00ff00' # Use this to set a custom background color for the currently playing queue item.
  selectedItemTextColor: '#000000' # Use this to set a custom text color for the currently playing queue item.
  showItemControls: true # default is true. Shows a drag handle on upcoming rows (drag to reorder them; already-played songs cannot be dragged), a Play next button on the right in a grey circle (also on played songs, to play one again; greyed out on the song that is already next), and a trash can to delete items after the current one. Drag and drop works with mouse/trackpad and with touch, by dragging from the handle; the list scrolls automatically when a drag is held near the top or bottom edge. Set to false to hide these controls.
  twoLineItems: true # default is true. Shows queue rows on two lines (title, then artist) with a larger thumbnail. Set to false for one-line rows.
  showDeleteButton: true # default is true. Shows the trash can on upcoming rows. Only applies when showItemControls is true. Set to false to hide the trash can (removing the setting does not hide it, since it is on by default).
```

### Search Configuration

The Search section allows you to search for music using the [Music Assistant](https://music-assistant.io/) integration. You must have Music Assistant installed and configured in Home Assistant to use this feature.

```yaml
search:
  title: Search # default is 'Search'. Use this to change the title for the search section.
  hideActivePlayerName: true # default is false. Hides the current player/group name in the search header.
  massConfigEntryId: '' # Leave empty to auto-discover Music Assistant. Only needed if you have multiple Music Assistant instances.
  defaultMediaType: track # default is none. Pre-select a media type (track, artist, album, playlist, radio, podcast).
  showOnlyMediaTypes: # Whitelist: only show and search these media types (track, artist, album, playlist, radio, podcast). Leave out for all.
    - track
    - album
  twoLineItems: true # default is false. Show search results (and album/playlist tracks) in two lines with larger thumbnails, like the queue.
  showProvider: true # default is false. Show which music provider (Spotify, YouTube Music, ...) each search result comes from.
  defaultViewMode: grid # default is list. Default search results view: list or grid (thumbnails).
  gridColumns: 4 # default is 4. Number of columns in grid view.
  searchLimit: 50 # default is 50. Maximum number of results to show per search.
  autoSearchMinChars: 3 # default is 2. Minimum characters before auto-search triggers.
  autoSearchDebounceMs: 1000 # default is 1000. Delay in milliseconds after typing before auto-search triggers.
```

Queue supports:

- Sonos queue (native Sonos integration)
- Music Assistant queue (requires `entityPlatform: music_assistant`)

If you use Music Assistant queue, install [mass_queue](https://github.com/droans/mass_queue) from HACS.

> **Tip — large playlists opening slowly:** if expanding a large Music Assistant playlist or album takes 10–30 seconds (and is fast the second time), the music provider may be rate-limiting Music Assistant's shared client. Check the Music Assistant log for `rate limited the shared client`; if you see it, configuring your own Spotify Developer app in the Music Assistant provider settings is recommended and may make large playlists open faster. Note that Spotify-owned playlists can still use the shared client even with a personal Client ID. See the [Music Assistant Spotify guide](https://www.music-assistant.io/music-providers/spotify/).

**Search Features:**

- Search for tracks, artists, albums, playlists, radio, or podcast shows
- Browse albums, artists, playlists, and podcast episodes (requires [mass_queue](https://github.com/droans/mass_queue))
- Play podcast shows or individual episodes; Music Assistant handles show playback and resume behavior
- Auto-search as you type (configurable)
- Select multiple items and play or queue them
- Favourite/unfavourite with the heart on search results (list and grid), on an opened album/playlist/artist/podcast and its tracks, and in the media browser on the opened item's header and its tracks/albums (not on the category overviews). Music Assistant only; requires [mass_queue](https://github.com/droans/mass_queue)
- State persists when switching sections

Music Assistant favorites include tracks, albums, artists, playlists, radio, and podcast shows. Podcast favorites use the existing Favorites view and appear under "Podcasts" when `mediaBrowser.favorites.sortByType` is enabled.

## Using individual section cards

As mentioned earlier, use the individual sections for more layout flexibility.

Here is an example:

![sections.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/sections.png)

```yaml
type: horizontal-stack
cards:
  - type: custom:sonos-card
    sections:
      - groups
      - volumes
  - type: custom:sonos-card
    sections:
      - player
  - type: custom:sonos-card
    sections:
      - grouping
      - media browser
```

## Theme variables

The following variables are being used and can be set in your theme to change the appearance of the card:

The card uses `--primary-color` for play/pause, progress indicators, and general highlights. Other player controls and the player name use `--secondary-text-color`.

In Groups, icons, text, and playing indicators use `--secondary-text-color`. `groups.backgroundColor` sets the default for all rows, and a non-blank `groups.selectedBackgroundColor` overrides it for the selected row. A row with no configured background tints `--secondary-background-color` with `--accent-color` when selected and `--primary-color` otherwise.

In Grouping, checked icons and slider fills use accent; unchecked slider fills use primary. Player names, volume icons, and percentages retain their normal text colors. Select all uses primary, select none uses error, and predefined group buttons use accent. Disabled controls retain their disabled styling.

```
--accent-color
--primary-color
--primary-text-color
--error-color
--secondary-text-color
--secondary-background-color
--disabled-text-color
```

Read more about using theme variables here: https://www.home-assistant.io/integrations/frontend/#defining-themes

## Blurred background

Create a modern look by using a blurred version of the album artwork as background. The normal artwork is displayed on top, and the header/controls have a semi-transparent background.

![blur.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/blur.png)

```yaml
type: custom:sonos-card
player:
  artwork:
    asBackground:
      blur: 10
      overlayOpacity: 0.7
```

## Slim version

This example will give a slimmer version of the card.

```yaml
type: custom:sonos-card
heightPercentage: 60
player:
  showVolumeUpAndDownButtons: true
  artwork:
    hide: true
  controlsLargeIcons: true
mediaBrowser:
  itemsPerRow: 6
  hideHeader: true
groups:
  compact: true
grouping:
  compact: true
footerHeight: 3.5
```

![slim.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/slim.png)
![slim_2.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/slim_2.png)

## Custom Favorites

You can add your own buttons to the Favorites section. This can be useful if you want to quickly start a specific radio station or playlist.

To determine what to configure for a button do the following:

1. Start playing the radio station or playlist you want to add. This can for instance be done in this card's favorites section or in the built-in Home Assistant Media page.
2. Open the Developer Tools in Home Assistant.
3. Go to the States tab.
4. Find the media player entity that is playing the radio station or playlist.
5. Look for the `media_content_id` and `media_content_type` attributes.
6. For the thumbnail, you can inspect the HTML to see what image the favorites section is using, or you can also use a local URL if you have the image stored locally.
7. Use these values to configure the custom favorite.

Example:
![custom_favorites.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/custom_favorites.png)

```yaml
type: custom:sonos-card
mediaBrowser:
  favorites:
    customFavorites:
      all: # 'all' means it will show for all players, otherwise specify the entity_id of the player.
        - title: BBC
          media_content_id: x-rincon-mp3radio://http://stream.live.vc.bbcmedia.co.uk/bbc_world_service
          media_content_type: music
          thumbnail: http://cdn-profiles.tunein.com/s24948/images/logoq.jpg?t=1
          contentIdRegexpForUseAs: .*radio-name.* # Optional: Use this regular expression, matched against the active player's media_content_id attribute, to decide when useTitleAsMediaTitle and useThumbnailAsArtwork should apply, especially when media_content_id changes between plays
          useTitleAsMediaTitle: true # Optional: use this favorite's title as the player media title when playing
          useThumbnailAsArtwork: true # Optional: use this favorite's thumbnail as the player artwork when playing
```

### Finding media_content_id (advanced)

If you want to find the `media_content_id` for a specific radio station, playlist, or media browser folder, sometimes the above method is not enough. If so, you can use the following method to find it:

1. Open your browser's Developer Tools (F12 or right-click → Inspect)
2. Go to the **Network** tab
3. Filter by **WS** (WebSocket)
4. Reload the page
5. Click on the `websocket` connection that appears
6. Go to the **Messages** tab
7. Filter messages by:
   - `play_media` - for finding content to play (custom favorites)
   - `browse_media` - for finding folder paths (media browser shortcuts)
8. Navigate to your playlist/folder and start playing it or click on it
9. A message will appear - click on it and expand the JSON object
10. Look for `media_content_id` and `media_content_type` in the data

Example for a playable item (custom favorite):

```json
{
  "service_data": {
    "entity_id": "media_player.living_room",
    "media_content_id": "spotify://playlist:1Oz4xMzRKtRiEs51243ZknqGJm",
    "media_content_type": "spotify://playlist"
  }
}
```

Example for a folder (media browser shortcut):

```json
{
  "type": "media_player/browse_media",
  "entity_id": "media_player.living_room",
  "media_content_id": "spotify://8fb1de564ba7e4c8c4561860574c83b9",
  "media_content_type": "spotify://library"
}
```

![media_content_id.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/media_content_id.png)

## Media Browser Shortcut

You can configure a shortcut button in the media browser header that takes you directly to a specific folder. This is especially useful for wall-mounted touch displays where you want quick access to frequently used folders like Spotify playlists.

### Example configuration

```yaml
type: custom:sonos-card
mediaBrowser:
  shortcut:
    media_content_id: 'spotify://8fb1de564ba7e4c8c4561860574c83b9'
    media_content_type: 'spotify://library'
    icon: 'mdi:spotify'
    name: 'My Spotify'
```

The shortcut button will appear in the media browser header (both in Favorites and Browse Media views), to the left of the other navigation icons. Clicking it will navigate directly to the specified folder, reducing multiple taps to just one.

## Media Browser Start Page

By default the media browser opens on Favorites, or on the page you saved with the "Set as start page" (folder-star) button in the header. That choice is stored in the browser's local storage, so it is per browser/device. To set the start page in YAML instead — the same on every device — use `mediaBrowser.startPage`, in the same form as the shortcut:

```yaml
type: custom:sonos-card
mediaBrowser:
  startPage:
    media_content_id: 'spotify://8fb1de564ba7e4c8c4561860574c83b9'
    media_content_type: 'spotify://library'
    name: 'My Spotify'
```

When `startPage` is set in config it wins over any start page saved in the UI, and the "Set as start page" button is hidden. Navigating around during a session still works as usual; the start page only decides where the browser opens.

## Dynamic volume level slider

The volume level slider dynamically adjusts its scale. Below the threshold (20% by default), it shows a scale up to 30%.
At or above the threshold, it shows a scale up to 100% and uses `--error-color` for the slider fill. While dragging, the scale remains fixed but the warning color follows the current volume.

![dynamic_volumes.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/dynamic_volumes.png)

Enable it in config with `dynamicVolumeSlider: true`

## Linking and Player Persistence

By default, you can append a player in URL hash (e.g. `#media_player.my_sonos_player`) to have that player selected.
You can change this behavior to use the browser's session storage by setting `storePlayerInSessionStorage: true`. This prevents the URL from changing when you select a player.

If `entityId` is configured for the card, both the URL hash and session storage will be ignored on initial load. See more in the Usage section above.

When a wrapper card updates the configuration with a different, nonempty `entityId`, that player is selected. Unchanged or removed `entityId` values preserve the current selection.

If you never want to remember the selected player, you can set `doNotRememberSelectedPlayer: true` to an empty string.

## Sort order of entities

If you want to have a custom sorting for your entities in the groups section you can use the `entities` configuration.
Default is otherwise to sort by entity name.

Example:

```yaml
type: custom:sonos-card
entities:
  - media_player.sonos_kitchen
  - media_player.sonos_hallway
  - media_player.sonos_bedroom
  - media_player.sonos_livingroom
```

## Device icons

You can configure icons for your devices. This is done under Home Assistant -> Settings -> Entities, select your device then configure the Icon property. If you have configured an icon, it will show in the groups section of the card.
It is recommended to install this one in HACS GitHub - elax46/custom-brand-icons. It has a lot of icons for different devices.

![device_icons.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/device_icons.png)

## CSS Styling

The recommend way to change look and feel is to use the built-in theming capabilities in Home Assistant, or use an already existing config option for this card (see Config section above). If that is not enough this card supports being styled with [card_mod](https://github.com/thomasloven/lovelace-card-mod).

Example:

```yaml
type: custom:sonos-card
card_mod:
  style: |
    ha-card {
      color: white !important;
      background: gray;
      --primary-color: pink;
      --secondary-text-color: white;
      --secondary-background-color: pink;
    }
```

The above YAML renders the following:

![styling.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/card_mod_1.png)

Here is another example of changing the position of the artwork in the player section:

```yaml
heightPercentage: auto
card_mod:
  style:
    sonos-player$: |
      .container {        
        grid-template-areas:
            'header artwork'
            'controls artwork' !important;
        grid-template-columns: 2fr 1fr !important;
      }
```

![img.png](https://github.com/punxaphil/custom-sonos-card/raw/main/img/card_mod_2.png)

## Deprecated configuration

These options still work, but are deprecated in favour of the `player.artwork` group above. If both an old and a new option are set, the new one wins.

| Deprecated | Use instead |
| --- | --- |
| `player.artworkAsBackground` | `player.artwork.asBackground` |
| `player.artworkAsBackgroundBlur` | `player.artwork.asBackground.blur` |
| `player.backgroundOverlayColor` | `player.artwork.asBackground.overlayColor` |
| `player.controlsAndHeaderBackgroundOpacity` | `player.artwork.asBackground.overlayOpacity` |
| `player.hideArtwork` | `player.artwork.hide` |
| `player.artworkBorderRadius` | `player.artwork.borderRadius` |
| `player.artworkHostname` | `player.artwork.hostname` |
| `player.artworkMinHeight` | `player.artwork.minHeight` |
| `player.fallbackArtwork` | `player.artwork.fallback` |
| `player.mediaArtworkOverrides` | `player.artwork.overrides` |
| `player.artwork.background` | `player.artwork.asBackground` |

# Contributing

### Prerequisites

- [Node.js](https://nodejs.org/) (see `.nvmrc` for the required version)
- A running Home Assistant instance with Sonos players (or other media players)

### Setup

1. Clone the repository and install dependencies:

```bash
git clone https://github.com/punxaphil/custom-sonos-card.git
cd custom-sonos-card
npm install
```

2. Create a `.env` file in the project root with your Home Assistant connection details:

```
HA_URL=https://your-ha-instance.local
HA_TOKEN=your-long-lived-access-token
HA_SSH_USER=root
HA_SSH_HOST=192.168.1.100
HA_SSH_PATH=/homeassistant/www/community
```

You can generate a long-lived access token from your HA profile page (`/profile` → Long-Lived Access Tokens).

For localhost deployments, set `HA_LOCALHOST_CONFIG_PATH` instead of the SSH variables.

For SSH to work, passwordless login (e.g. using ssh-copy-id) is expected to already be setup.

### Available Commands

| Command                    | Description                                    |
| -------------------------- | ---------------------------------------------- |
| `npm run deploy`           | Lint, build and deploy to HA via SSH           |
| `npm run deploy:localhost` | Lint, build and deploy to a local HA instance  |
| `npm run deploy:remote`    | Lint, build and deploy to a remote HA instance |

### Development Workflow

1. Make your changes in `src/`.
2. Run `npm run deploy` to build and deploy to your HA instance for manual testing. The deploy script uploads both JavaScript and precompressed gzip files and advances the resource version (`hacstag`) to at least the current timestamp so HA picks up the new build without reusing an older cached version.
   - If you instead want to manually copy the built file to your HA instance, you can find it in `dist/custom-sonos-card.js`. Copy this file to your HA `www/community/custom-sonos-card/` directory and update the resource reference in your Lovelace config if needed. If a `.js.gz` file already exists beside it, regenerate or remove that compressed copy too, since HA may serve it instead.
3. Commit using [Conventional Commits](https://www.conventionalcommits.org/) format (e.g. `feat: add new feature`, `fix: resolve bug`, `feat(favorites): scoped feature`). This is used for automatic release note generation.

### Pull Requests

1. Fork the repository and create a new branch for your feature or bug fix.
2. Make your changes and ensure they follow the existing code style and copilot-instructions.md guidelines.
3. Run the build and deploy process to test your changes in a real HA environment.
4. Once you're satisfied with your changes, push your branch and create a pull request against the `main` repository.
5. Provide a clear description of your changes and the motivation behind them in the pull request.
6. The maintainers will review your pull request, provide feedback if necessary, and merge it once it's ready.
