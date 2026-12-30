/**
 * Dino Runner - accessible edition (Phase 1.5)
 * ============================================
 * GENERATED FILE - do not edit by hand. Run `npm run build:1.5` to rebuild it.
 *
 * Built from phase1/js/game.js (the Chrome offline runner). Everything that
 * makes it a game - physics, obstacle generation, hit boxes, scoring, sprites,
 * the 700 point night cycle, the game over panel - is unchanged Chromium code.
 * The patches below only open hooks for the accessibility layer in js/app.js:
 *
 *   - window.__dino15Keycodes: the live key code table (key remapping)
 *   - window.__dino15: hooks for events, practice mode, obstacle cues, audio,
 *     toggle-duck, reduced motion and input blocking while UI controls are used
 *   - pause()/resume()/pressJump()/setDuckHeld()/resetRun()/setSpeedMode()
 *     methods for the on-screen buttons, the settings dialog and shortcuts
 *   - reversible slow / gentle speed modes
 *
 * Original game: Copyright 2014 The Chromium Authors, BSD-3-Clause.
 */
(() => {
  "use strict";
  function assert(value, message) {
    if (value) {
      return;
    }
    throw new Error("Assertion failed" + (message ? `: ${message}` : ""));
  }
  class LoadTimeData {
    data_ = null;
    set data(value) {
      assert(!this.data_, "Re-setting data.");
      this.data_ = value;
    }
    valueExists(id) {
      assert(this.data_, "No data. Did you remember to include strings.js?");
      return id in this.data_;
    }
    getValue(id) {
      assert(this.data_, "No data. Did you remember to include strings.js?");
      const value = this.data_[id];
      assert(typeof value !== "undefined", "Could not find value for " + id);
      return value;
    }
    getString(id) {
      const value = this.getValue(id);
      assert(typeof value === "string", `[${value}] (${id}) is not a string`);
      return value;
    }
    getStringF(id, ...args) {
      const value = this.getString(id);
      if (!value) {
        return "";
      }
      return this.substituteString(value, ...args);
    }
    substituteString(label, ...args) {
      return label.replace(/\$(.|$|\n)/g, function (m) {
        assert(m.match(/\$[$1-9]/), "Unescaped $ found in localized string.");
        if (m === "$$") {
          return "$";
        }
        const substitute = args[Number(m[1]) - 1];
        if (substitute === undefined || substitute === null) {
          return "";
        }
        return substitute.toString();
      });
    }
    getSubstitutedStringPieces(label, ...args) {
      const pieces = (label.match(/(\$[1-9])|(([^$]|\$([^1-9]|$))+)/g) || []).map(function (p) {
        if (!p.match(/^\$[1-9]$/)) {
          assert((p.match(/\$/g) || []).length % 2 === 0, "Unescaped $ found in localized string.");
          return { value: p.replace(/\$\$/g, "$"), arg: null };
        }
        const substitute = args[Number(p[1]) - 1];
        if (substitute === undefined || substitute === null) {
          return { value: "", arg: p };
        }
        return { value: substitute.toString(), arg: p };
      });
      return pieces;
    }
    getBoolean(id) {
      const value = this.getValue(id);
      assert(typeof value === "boolean", `[${value}] (${id}) is not a boolean`);
      return value;
    }
    getInteger(id) {
      const value = this.getValue(id);
      assert(typeof value === "number", `[${value}] (${id}) is not a number`);
      assert(value === Math.floor(value), "Number isn't integer: " + value);
      return value;
    }
    overrideValues(replacements) {
      assert(typeof replacements === "object", "Replacements must be a dictionary object.");
      assert(this.data_, "Data must exist before being overridden");
      for (const key in replacements) {
        this.data_[key] = replacements[key];
      }
    }
    resetForTesting(newData = null) {
      this.data_ = newData;
    }
    isInitialized() {
      return this.data_ !== null;
    }
  }
  const loadTimeData = new LoadTimeData();
  function getRequiredElement(id) {
    const el = document.querySelector(`#${id}`);
    assert(el);
    assert(el instanceof HTMLElement);
    return el;
  }
  const HIDDEN_CLASS = "hidden";
  const IS_IOS = /CriOS/.test(window.navigator.userAgent);
  const IS_HIDPI = window.devicePixelRatio > 1;
  const IS_MOBILE = /Android/.test(window.navigator.userAgent) || IS_IOS;
  const IS_RTL = document.documentElement.dir === "rtl";
  const FPS = 60;
  const DEFAULT_DIMENSIONS = { width: 600, height: 150 };
  function getRandomNum(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function getTimeStamp() {
    return IS_IOS ? new Date().getTime() : performance.now();
  }
  var Dimensions;
  (function (Dimensions) {
    Dimensions[(Dimensions["WIDTH"] = 10)] = "WIDTH";
    Dimensions[(Dimensions["HEIGHT"] = 13)] = "HEIGHT";
    Dimensions[(Dimensions["DEST_WIDTH"] = 11)] = "DEST_WIDTH";
  })(Dimensions || (Dimensions = {}));
  var Config$2;
  (function (Config) {
    Config[(Config["MAX_DISTANCE_UNITS"] = 5)] = "MAX_DISTANCE_UNITS";
    Config[(Config["ACHIEVEMENT_DISTANCE"] = 100)] = "ACHIEVEMENT_DISTANCE";
    Config[(Config["COEFFICIENT"] = 0.025)] = "COEFFICIENT";
    Config[(Config["FLASH_DURATION"] = 250)] = "FLASH_DURATION";
    Config[(Config["FLASH_ITERATIONS"] = 3)] = "FLASH_ITERATIONS";
    Config[(Config["HIGH_SCORE_HIT_AREA_PADDING"] = 4)] = "HIGH_SCORE_HIT_AREA_PADDING";
  })(Config$2 || (Config$2 = {}));
  class DistanceMeter {
    achievement = false;
    canvas;
    canvasCtx;
    image;
    spritePos;
    x = 0;
    y = 5;
    maxScore = 0;
    highScore = "0";
    digits = [];
    defaultString = "";
    flashTimer = 0;
    flashIterations = 0;
    flashingRafId = null;
    highScoreBounds = null;
    highScoreFlashing = false;
    maxScoreUnits = Config$2.MAX_DISTANCE_UNITS;
    canvasWidth;
    frameTimeStamp;
    constructor(canvas, spritePos, canvasWidth, imageSpriteProvider) {
      this.canvas = canvas;
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.image = imageSpriteProvider.getRunnerImageSprite();
      this.spritePos = spritePos;
      this.canvasWidth = canvasWidth;
      this.init(canvasWidth);
    }
    init(width) {
      let maxDistanceStr = "";
      this.calcXpos(width);
      this.maxScore = this.maxScoreUnits;
      for (let i = 0; i < this.maxScoreUnits; i++) {
        this.draw(i, 0);
        this.defaultString += "0";
        maxDistanceStr += "9";
      }
      this.maxScore = parseInt(maxDistanceStr, 10);
    }
    calcXpos(canvasWidth) {
      this.x = canvasWidth - Dimensions.DEST_WIDTH * (this.maxScoreUnits + 1);
    }
    draw(digitPos, value, highScore) {
      let sourceWidth = Dimensions.WIDTH;
      let sourceHeight = Dimensions.HEIGHT;
      let sourceX = Dimensions.WIDTH * value;
      let sourceY = 0;
      const targetX = digitPos * Dimensions.DEST_WIDTH;
      const targetY = this.y;
      const targetWidth = Dimensions.WIDTH;
      const targetHeight = Dimensions.HEIGHT;
      if (IS_HIDPI) {
        sourceWidth *= 2;
        sourceHeight *= 2;
        sourceX *= 2;
      }
      sourceX += this.spritePos.x;
      sourceY += this.spritePos.y;
      this.canvasCtx.save();
      if (IS_RTL) {
        const translateX = highScore
          ? this.canvasWidth - Dimensions.WIDTH * (this.maxScoreUnits + 3)
          : this.canvasWidth - Dimensions.WIDTH;
        this.canvasCtx.translate(translateX, this.y);
        this.canvasCtx.scale(-1, 1);
      } else {
        const highScoreX = this.x - this.maxScoreUnits * 2 * Dimensions.WIDTH;
        this.canvasCtx.translate(highScore ? highScoreX : this.x, this.y);
      }
      this.canvasCtx.drawImage(
        this.image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        targetX,
        targetY,
        targetWidth,
        targetHeight,
      );
      this.canvasCtx.restore();
    }
    getActualDistance(distance) {
      return distance ? Math.round(distance * Config$2.COEFFICIENT) : 0;
    }
    update(deltaTime, distance) {
      let paint = true;
      let playSound = false;
      if (!this.achievement) {
        distance = this.getActualDistance(distance);
        if (distance > this.maxScore && this.maxScoreUnits === Config$2.MAX_DISTANCE_UNITS) {
          this.maxScoreUnits++;
          this.maxScore = parseInt(this.maxScore + "9", 10);
        }
        if (distance > 0) {
          if (distance % Config$2.ACHIEVEMENT_DISTANCE === 0) {
            this.achievement = true;
            this.flashTimer = 0;
            playSound = true;
          }
          const distanceStr = (this.defaultString + distance).substr(-this.maxScoreUnits);
          this.digits = distanceStr.split("");
        } else {
          this.digits = this.defaultString.split("");
        }
      } else {
        if (this.flashIterations <= Config$2.FLASH_ITERATIONS) {
          this.flashTimer += deltaTime;
          if (this.flashTimer < Config$2.FLASH_DURATION) {
            paint = false;
          } else if (this.flashTimer > Config$2.FLASH_DURATION * 2) {
            this.flashTimer = 0;
            this.flashIterations++;
          }
        } else {
          this.achievement = false;
          this.flashIterations = 0;
          this.flashTimer = 0;
        }
      }
      if (paint) {
        for (let i = this.digits.length - 1; i >= 0; i--) {
          this.draw(i, parseInt(this.digits[i], 10));
        }
      }
      this.drawHighScore();
      return playSound;
    }
    drawHighScore() {
      if (this.highScore.length > 0) {
        this.canvasCtx.save();
        this.canvasCtx.globalAlpha = 0.8;
        for (let i = this.highScore.length - 1; i >= 0; i--) {
          const characterToDraw = this.highScore[i];
          let characterSpritePosition = parseInt(characterToDraw, 10);
          if (isNaN(characterSpritePosition)) {
            switch (characterToDraw) {
              case "H":
                characterSpritePosition = 10;
                break;
              case "I":
                characterSpritePosition = 11;
                break;
              default:
                continue;
            }
          }
          this.draw(i, characterSpritePosition, true);
        }
        this.canvasCtx.restore();
      }
    }
    setHighScore(distance) {
      distance = this.getActualDistance(distance);
      const highScoreStr = (this.defaultString + distance).substr(-this.maxScoreUnits);
      this.highScore = "HI " + highScoreStr;
    }
    hasClickedOnHighScore(e) {
      let x = 0;
      let y = 0;
      if (e instanceof TouchEvent) {
        const canvasBounds = this.canvas.getBoundingClientRect();
        x = e.touches[0].clientX - canvasBounds.left;
        y = e.touches[0].clientY - canvasBounds.top;
      } else if (e instanceof MouseEvent) {
        x = e.offsetX;
        y = e.offsetY;
      }
      this.highScoreBounds = this.getHighScoreBounds();
      return (
        x >= this.highScoreBounds.x &&
        x <= this.highScoreBounds.x + this.highScoreBounds.width &&
        y >= this.highScoreBounds.y &&
        y <= this.highScoreBounds.y + this.highScoreBounds.height
      );
    }
    getHighScoreBounds() {
      return {
        x:
          this.x - this.maxScoreUnits * 2 * Dimensions.WIDTH - Config$2.HIGH_SCORE_HIT_AREA_PADDING,
        y: this.y,
        width:
          Dimensions.WIDTH * (this.highScore.length + 1) + Config$2.HIGH_SCORE_HIT_AREA_PADDING,
        height: Dimensions.HEIGHT + Config$2.HIGH_SCORE_HIT_AREA_PADDING * 2,
      };
    }
    flashHighScore() {
      const now = getTimeStamp();
      const deltaTime = now - (this.frameTimeStamp || now);
      let paint = true;
      this.frameTimeStamp = now;
      if (this.flashIterations > Config$2.FLASH_ITERATIONS * 2) {
        this.cancelHighScoreFlashing();
        return;
      }
      this.flashTimer += deltaTime;
      if (this.flashTimer < Config$2.FLASH_DURATION) {
        paint = false;
      } else if (this.flashTimer > Config$2.FLASH_DURATION * 2) {
        this.flashTimer = 0;
        this.flashIterations++;
      }
      if (paint) {
        this.drawHighScore();
      } else {
        this.clearHighScoreBounds();
      }
      this.flashingRafId = requestAnimationFrame(this.flashHighScore.bind(this));
    }
    clearHighScoreBounds() {
      assert(this.highScoreBounds);
      this.canvasCtx.save();
      this.canvasCtx.fillStyle = "#fff";
      this.canvasCtx.rect(
        this.highScoreBounds.x,
        this.highScoreBounds.y,
        this.highScoreBounds.width,
        this.highScoreBounds.height,
      );
      this.canvasCtx.fill();
      this.canvasCtx.restore();
    }
    startHighScoreFlashing() {
      this.highScoreFlashing = true;
      this.flashHighScore();
    }
    isHighScoreFlashing() {
      return this.highScoreFlashing;
    }
    cancelHighScoreFlashing() {
      if (this.flashingRafId) {
        cancelAnimationFrame(this.flashingRafId);
      }
      this.flashIterations = 0;
      this.flashTimer = 0;
      this.highScoreFlashing = false;
      this.clearHighScoreBounds();
      this.drawHighScore();
    }
    resetHighScore() {
      this.setHighScore(0);
      this.cancelHighScoreFlashing();
    }
    reset() {
      this.update(0, 0);
      this.achievement = false;
    }
  }
  const GAME_TYPE = [];
  class CollisionBox {
    x;
    y;
    width;
    height;
    constructor(x, y, width, height) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
    }
  }
  const spriteDefinitionByType = {
    original: {
      ldpi: {
        backgroundEl: { x: 86, y: 2 },
        cactusLarge: { x: 332, y: 2 },
        cactusSmall: { x: 228, y: 2 },
        obstacle2: { x: 332, y: 2 },
        obstacle: { x: 228, y: 2 },
        cloud: { x: 86, y: 2 },
        horizon: { x: 2, y: 54 },
        moon: { x: 484, y: 2 },
        pterodactyl: { x: 134, y: 2 },
        restart: { x: 2, y: 68 },
        textSprite: { x: 655, y: 2 },
        tRex: { x: 848, y: 2 },
        star: { x: 645, y: 2 },
        collectable: { x: 0, y: 0 },
        altGameEnd: { x: 32, y: 0 },
      },
      hdpi: {
        backgroundEl: { x: 166, y: 2 },
        cactusLarge: { x: 652, y: 2 },
        cactusSmall: { x: 446, y: 2 },
        obstacle2: { x: 652, y: 2 },
        obstacle: { x: 446, y: 2 },
        cloud: { x: 166, y: 2 },
        horizon: { x: 2, y: 104 },
        moon: { x: 954, y: 2 },
        pterodactyl: { x: 260, y: 2 },
        restart: { x: 2, y: 130 },
        textSprite: { x: 1294, y: 2 },
        tRex: { x: 1678, y: 2 },
        star: { x: 1276, y: 2 },
        collectable: { x: 0, y: 0 },
        altGameEnd: { x: 64, y: 0 },
      },
      maxGapCoefficient: 1.5,
      maxObstacleLength: 3,
      hasClouds: true,
      bottomPad: 10,
      obstacles: [
        {
          type: "cactusSmall",
          width: 17,
          height: 35,
          yPos: 105,
          multipleSpeed: 4,
          minGap: 120,
          minSpeed: 0,
          collisionBoxes: [
            { x: 0, y: 7, width: 5, height: 27 },
            { x: 4, y: 0, width: 6, height: 34 },
            { x: 10, y: 4, width: 7, height: 14 },
          ],
        },
        {
          type: "cactusLarge",
          width: 25,
          height: 50,
          yPos: 90,
          multipleSpeed: 7,
          minGap: 120,
          minSpeed: 0,
          collisionBoxes: [
            { x: 0, y: 12, width: 7, height: 38 },
            { x: 8, y: 0, width: 7, height: 49 },
            { x: 13, y: 10, width: 10, height: 38 },
          ],
        },
        {
          type: "pterodactyl",
          width: 46,
          height: 40,
          yPos: [100, 75, 50],
          yPosMobile: [100, 50],
          multipleSpeed: 999,
          minSpeed: 8.5,
          minGap: 150,
          collisionBoxes: [
            { x: 15, y: 15, width: 16, height: 5 },
            { x: 18, y: 21, width: 24, height: 6 },
            { x: 2, y: 14, width: 4, height: 3 },
            { x: 6, y: 10, width: 4, height: 7 },
            { x: 10, y: 8, width: 6, height: 9 },
          ],
          numFrames: 2,
          frameRate: 1e3 / 6,
          speedOffset: 0.8,
        },
        {
          type: "collectable",
          width: 31,
          height: 24,
          yPos: 104,
          multipleSpeed: 1e3,
          minGap: 9999,
          minSpeed: 0,
          collisionBoxes: [{ x: 0, y: 0, width: 32, height: 25 }],
        },
      ],
      backgroundEl: { CLOUD: { height: 14, offset: 4, width: 46, xPos: 1, fixed: false } },
      backgroundElConfig: { maxBgEls: 1, maxGap: 400, minGap: 100, pos: 0, speed: 0.5, yPos: 125 },
      lines: [{ sourceX: 2, sourceY: 52, width: 600, height: 12, yPos: 127 }],
      altGameOverTextConfig: {
        textX: 32,
        textY: 0,
        textWidth: 246,
        textHeight: 17,
        flashDuration: 1500,
        flashing: false,
      },
    },
  };
  const RESTART_ANIM_DURATION = 875;
  const LOGO_PAUSE_DURATION = 875;
  const FLASH_ITERATIONS = 5;
  const animConfig = {
    frames: [0, 36, 72, 108, 144, 180, 216, 252],
    msPerFrame: RESTART_ANIM_DURATION / 8,
  };
  const defaultPanelDimensions = {
    textX: 0,
    textY: 13,
    textWidth: 191,
    textHeight: 11,
    restartWidth: 36,
    restartHeight: 32,
  };
  class GameOverPanel {
    canvasCtx;
    canvasDimensions;
    textImgPos;
    restartImgPos;
    imageSpriteProvider;
    altGameEndImgPos;
    altGameModeActive;
    frameTimeStamp = 0;
    animTimer = 0;
    currentFrame = 0;
    gameOverRafId = null;
    flashTimer = 0;
    flashCounter = 0;
    originalText = true;
    constructor(
      canvas,
      textImgPos,
      restartImgPos,
      dimensions,
      imageSpriteProvider,
      altGameEndImgPos,
      altGameActive,
    ) {
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.canvasDimensions = dimensions;
      this.textImgPos = textImgPos;
      this.restartImgPos = restartImgPos;
      this.imageSpriteProvider = imageSpriteProvider;
      this.altGameEndImgPos = altGameEndImgPos ?? null;
      this.altGameModeActive = altGameActive ?? false;
    }
    updateDimensions(width, height) {
      this.canvasDimensions.width = width;
      if (height) {
        this.canvasDimensions.height = height;
      }
      this.currentFrame = animConfig.frames.length - 1;
    }
    drawGameOverText(dimensions, useAltText) {
      const centerX = this.canvasDimensions.width / 2;
      let textSourceX = dimensions.textX;
      let textSourceY = dimensions.textY;
      let textSourceWidth = dimensions.textWidth;
      let textSourceHeight = dimensions.textHeight;
      const textTargetX = Math.round(centerX - dimensions.textWidth / 2);
      const textTargetY = Math.round((this.canvasDimensions.height - 25) / 3);
      const textTargetWidth = dimensions.textWidth;
      const textTargetHeight = dimensions.textHeight;
      if (IS_HIDPI) {
        textSourceY *= 2;
        textSourceX *= 2;
        textSourceWidth *= 2;
        textSourceHeight *= 2;
      }
      if (!useAltText) {
        textSourceX += this.textImgPos.x;
        textSourceY += this.textImgPos.y;
      }
      const spriteSource = useAltText
        ? this.imageSpriteProvider.getAltCommonImageSprite()
        : this.imageSpriteProvider.getOrigImageSprite();
      assert(spriteSource);
      this.canvasCtx.save();
      if (IS_RTL) {
        this.canvasCtx.translate(this.canvasDimensions.width, 0);
        this.canvasCtx.scale(-1, 1);
      }
      this.canvasCtx.drawImage(
        spriteSource,
        textSourceX,
        textSourceY,
        textSourceWidth,
        textSourceHeight,
        textTargetX,
        textTargetY,
        textTargetWidth,
        textTargetHeight,
      );
      this.canvasCtx.restore();
    }
    drawAltGameElements(tRex) {
      const spriteDefinition = this.imageSpriteProvider.getSpriteDefinition();
      if (this.altGameModeActive && spriteDefinition) {
        assert(this.altGameEndImgPos);
        const altGameEndConfig = spriteDefinition.altGameEndConfig;
        assert(altGameEndConfig);
        let altGameEndSourceWidth = altGameEndConfig.width;
        let altGameEndSourceHeight = altGameEndConfig.height;
        const altGameEndTargetX = tRex.xPos + altGameEndConfig.xOffset;
        const altGameEndTargetY = tRex.yPos + altGameEndConfig.yOffset;
        if (IS_HIDPI) {
          altGameEndSourceWidth *= 2;
          altGameEndSourceHeight *= 2;
        }
        const altCommonImageSprite = this.imageSpriteProvider.getAltCommonImageSprite();
        assert(altCommonImageSprite);
        this.canvasCtx.drawImage(
          altCommonImageSprite,
          this.altGameEndImgPos.x,
          this.altGameEndImgPos.y,
          altGameEndSourceWidth,
          altGameEndSourceHeight,
          altGameEndTargetX,
          altGameEndTargetY,
          altGameEndConfig.width,
          altGameEndConfig.height,
        );
      }
    }
    drawRestartButton() {
      const dimensions = defaultPanelDimensions;
      let framePosX = animConfig.frames[this.currentFrame];
      let restartSourceWidth = dimensions.restartWidth;
      let restartSourceHeight = dimensions.restartHeight;
      const restartTargetX = this.canvasDimensions.width / 2 - dimensions.restartHeight / 2;
      const restartTargetY = this.canvasDimensions.height / 2;
      if (IS_HIDPI) {
        restartSourceWidth *= 2;
        restartSourceHeight *= 2;
        framePosX *= 2;
      }
      this.canvasCtx.save();
      if (IS_RTL) {
        this.canvasCtx.translate(this.canvasDimensions.width, 0);
        this.canvasCtx.scale(-1, 1);
      }
      const origImageSprite = this.imageSpriteProvider.getOrigImageSprite();
      this.canvasCtx.drawImage(
        origImageSprite,
        this.restartImgPos.x + framePosX,
        this.restartImgPos.y,
        restartSourceWidth,
        restartSourceHeight,
        restartTargetX,
        restartTargetY,
        dimensions.restartWidth,
        dimensions.restartHeight,
      );
      this.canvasCtx.restore();
    }
    draw(altGameModeActive, tRex) {
      if (altGameModeActive) {
        this.altGameModeActive = altGameModeActive;
      }
      this.drawGameOverText(defaultPanelDimensions, false);
      this.drawRestartButton();
      if (tRex) {
        this.drawAltGameElements(tRex);
      }
      this.update();
    }
    update() {
      const now = getTimeStamp();
      const deltaTime = now - (this.frameTimeStamp || now);
      this.frameTimeStamp = now;
      this.animTimer += deltaTime;
      this.flashTimer += deltaTime;
      if (this.currentFrame === 0 && this.animTimer > LOGO_PAUSE_DURATION) {
        this.animTimer = 0;
        this.currentFrame++;
        this.drawRestartButton();
      } else if (this.currentFrame > 0 && this.currentFrame < animConfig.frames.length) {
        if (this.animTimer >= animConfig.msPerFrame) {
          this.currentFrame++;
          this.drawRestartButton();
        }
      } else if (!this.altGameModeActive && this.currentFrame === animConfig.frames.length) {
        this.reset();
        return;
      }
      if (this.altGameModeActive && spriteDefinitionByType.original.altGameOverTextConfig) {
        const altTextConfig = spriteDefinitionByType.original.altGameOverTextConfig;
        if (altTextConfig.flashing) {
          if (
            this.flashCounter < FLASH_ITERATIONS &&
            this.flashTimer > altTextConfig.flashDuration
          ) {
            this.flashTimer = 0;
            this.originalText = !this.originalText;
            this.clearGameOverTextBounds();
            if (this.originalText) {
              this.drawGameOverText(defaultPanelDimensions, false);
              this.flashCounter++;
            } else {
              this.drawGameOverText(altTextConfig, true);
            }
          } else if (this.flashCounter >= FLASH_ITERATIONS) {
            this.reset();
            return;
          }
        } else {
          this.clearGameOverTextBounds(altTextConfig);
          this.drawGameOverText(altTextConfig, true);
        }
      }
      this.gameOverRafId = requestAnimationFrame(this.update.bind(this));
    }
    clearGameOverTextBounds(dimensions = defaultPanelDimensions) {
      this.canvasCtx.save();
      this.canvasCtx.clearRect(
        Math.round(this.canvasDimensions.width / 2 - dimensions.textWidth / 2),
        Math.round((this.canvasDimensions.height - 25) / 3),
        dimensions.textWidth,
        dimensions.textHeight + 4,
      );
      this.canvasCtx.restore();
    }
    reset() {
      if (this.gameOverRafId) {
        cancelAnimationFrame(this.gameOverRafId);
        this.gameOverRafId = null;
      }
      this.animTimer = 0;
      this.frameTimeStamp = 0;
      this.currentFrame = 0;
      this.flashTimer = 0;
      this.flashCounter = 0;
      this.originalText = true;
    }
  }
  class GeneratedSoundFx {
    constructor() {
      this.context = new AudioContext();
      if (IS_IOS) {
        this.context.onstatechange = () => {
          if (this.context.state !== "running") {
            this.context.resume();
          }
        };
        this.context.resume();
      }
      this.panner = this.context.createStereoPanner ? this.context.createStereoPanner() : null;
    }
    context;
    panner = null;
    bgSoundIntervalId = null;
    stopAll() {
      this.cancelFootSteps();
    }
    playNote(frequency, startTime, duration, vol = 0.01, pan = 0) {
      const osc1 = this.context.createOscillator();
      const osc2 = this.context.createOscillator();
      const volume = this.context.createGain();
      osc1.type = "triangle";
      osc2.type = "triangle";
      volume.gain.value = 0.1;
      if (this.panner) {
        this.panner.pan.value = pan;
        osc1.connect(volume).connect(this.panner);
        osc2.connect(volume).connect(this.panner);
        this.panner.connect(this.context.destination);
      } else {
        osc1.connect(volume);
        osc2.connect(volume);
        volume.connect(this.context.destination);
      }
      osc1.frequency.value = frequency + 1;
      osc2.frequency.value = frequency - 2;
      volume.gain.setValueAtTime(vol, startTime + duration - 0.05);
      volume.gain.linearRampToValueAtTime(1e-5, startTime + duration);
      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration);
      osc2.stop(startTime + duration);
    }
    background() {
      const now = this.context.currentTime;
      this.playNote(493.883, now, 0.116);
      this.playNote(659.255, now + 0.116, 0.232);
      this.loopFootSteps();
    }
    loopFootSteps() {
      if (!this.bgSoundIntervalId) {
        this.bgSoundIntervalId = setInterval(() => {
          this.playNote(73.42, this.context.currentTime, 0.05, 0.16);
          this.playNote(69.3, this.context.currentTime + 0.116, 0.116, 0.16);
        }, 280);
      }
    }
    cancelFootSteps() {
      if (this.bgSoundIntervalId) {
        clearInterval(this.bgSoundIntervalId);
        this.bgSoundIntervalId = null;
        this.playNote(103.83, this.context.currentTime, 0.232, 0.02);
        this.playNote(116.54, this.context.currentTime + 0.116, 0.232, 0.02);
      }
    }
    collect() {
      this.cancelFootSteps();
      const now = this.context.currentTime;
      this.playNote(830.61, now, 0.116);
      this.playNote(1318.51, now + 0.116, 0.232);
    }
    jump() {
      const now = this.context.currentTime;
      this.playNote(659.25, now, 0.116, 0.3, -0.6);
      this.playNote(880, now + 0.116, 0.232, 0.3, -0.6);
    }
  }
  let globalConfig = {
    maxBgEls: 0,
    maxGap: 0,
    minGap: 0,
    msPerFrame: 0,
    pos: 0,
    speed: 0,
    yPos: 0,
  };
  function getGlobalConfig() {
    return globalConfig;
  }
  function setGlobalConfig(config) {
    globalConfig = config;
  }
  class BackgroundEl {
    gap;
    xPos;
    remove = false;
    canvas;
    canvasCtx;
    spritePos;
    yPos = 0;
    type;
    animTimer = 0;
    spriteConfig;
    switchFrames = false;
    imageSpriteProvider;
    constructor(canvas, spritePos, containerWidth, type, imageSpriteProvider) {
      this.canvas = canvas;
      const canvasContext = this.canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.spritePos = spritePos;
      this.imageSpriteProvider = imageSpriteProvider;
      this.xPos = containerWidth;
      this.type = type;
      this.gap = getRandomNum(getGlobalConfig().minGap, getGlobalConfig().maxGap);
      const spriteConfig = imageSpriteProvider.getSpriteDefinition().backgroundEl[this.type];
      assert(spriteConfig);
      this.spriteConfig = spriteConfig;
      this.init();
    }
    init() {
      if (this.spriteConfig.fixed) {
        assert(this.spriteConfig.fixedXPos);
        this.xPos = this.spriteConfig.fixedXPos;
      }
      this.yPos = getGlobalConfig().yPos - this.spriteConfig.height + this.spriteConfig.offset;
      this.draw();
    }
    draw() {
      this.canvasCtx.save();
      let sourceWidth = this.spriteConfig.width;
      let sourceHeight = this.spriteConfig.height;
      let sourceX = this.spriteConfig.xPos;
      const outputWidth = sourceWidth;
      const outputHeight = sourceHeight;
      const imageSprite = this.imageSpriteProvider.getRunnerImageSprite();
      assert(imageSprite);
      if (IS_HIDPI) {
        sourceWidth *= 2;
        sourceHeight *= 2;
        sourceX *= 2;
      }
      this.canvasCtx.drawImage(
        imageSprite,
        sourceX,
        this.spritePos.y,
        sourceWidth,
        sourceHeight,
        this.xPos,
        this.yPos,
        outputWidth,
        outputHeight,
      );
      this.canvasCtx.restore();
    }
    update(speed) {
      if (!this.remove) {
        if (this.spriteConfig.fixed) {
          const globalConfig = getGlobalConfig();
          assert(globalConfig.msPerFrame);
          this.animTimer += speed;
          if (this.animTimer > globalConfig.msPerFrame) {
            this.animTimer = 0;
            this.switchFrames = !this.switchFrames;
          }
          if (this.spriteConfig.fixedYPos1 && this.spriteConfig.fixedYPos2) {
            this.yPos = this.switchFrames
              ? this.spriteConfig.fixedYPos1
              : this.spriteConfig.fixedYPos2;
          }
        } else {
          this.xPos -= getGlobalConfig().speed;
        }
        this.draw();
        if (!this.isVisible()) {
          this.remove = true;
        }
      }
    }
    isVisible() {
      return this.xPos + this.spriteConfig.width > 0;
    }
  }
  class Cloud {
    gap;
    xPos;
    remove = false;
    yPos = 0;
    canvasCtx;
    spritePos;
    imageSpriteProvider;
    constructor(canvas, spritePos, containerWidth, imageSpriteProvider) {
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.xPos = containerWidth;
      this.spritePos = spritePos;
      this.imageSpriteProvider = imageSpriteProvider;
      this.gap = getRandomNum(Config$1.MIN_CLOUD_GAP, Config$1.MAX_CLOUD_GAP);
      this.init();
    }
    init() {
      this.yPos = getRandomNum(Config$1.MAX_SKY_LEVEL, Config$1.MIN_SKY_LEVEL);
      this.draw();
    }
    draw() {
      const runnerImageSprite = this.imageSpriteProvider.getRunnerImageSprite();
      this.canvasCtx.save();
      let sourceWidth = Config$1.WIDTH;
      let sourceHeight = Config$1.HEIGHT;
      const outputWidth = sourceWidth;
      const outputHeight = sourceHeight;
      if (IS_HIDPI) {
        sourceWidth = sourceWidth * 2;
        sourceHeight = sourceHeight * 2;
      }
      this.canvasCtx.drawImage(
        runnerImageSprite,
        this.spritePos.x,
        this.spritePos.y,
        sourceWidth,
        sourceHeight,
        this.xPos,
        this.yPos,
        outputWidth,
        outputHeight,
      );
      this.canvasCtx.restore();
    }
    update(speed) {
      if (!this.remove) {
        this.xPos -= Math.ceil(speed);
        this.draw();
        if (!this.isVisible()) {
          this.remove = true;
        }
      }
    }
    isVisible() {
      return this.xPos + Config$1.WIDTH > 0;
    }
  }
  var Config$1;
  (function (Config) {
    Config[(Config["HEIGHT"] = 14)] = "HEIGHT";
    Config[(Config["MAX_CLOUD_GAP"] = 400)] = "MAX_CLOUD_GAP";
    Config[(Config["MAX_SKY_LEVEL"] = 30)] = "MAX_SKY_LEVEL";
    Config[(Config["MIN_CLOUD_GAP"] = 100)] = "MIN_CLOUD_GAP";
    Config[(Config["MIN_SKY_LEVEL"] = 71)] = "MIN_SKY_LEVEL";
    Config[(Config["WIDTH"] = 46)] = "WIDTH";
  })(Config$1 || (Config$1 = {}));
  class HorizonLine {
    canvasCtx;
    xPos;
    yPos = 0;
    bumpThreshold = 0.5;
    sourceXPos;
    spritePos;
    sourceDimensions;
    dimensions;
    imageSpriteProvider;
    constructor(canvas, lineConfig, imageSpriteProvider) {
      let sourceX = lineConfig.sourceX;
      let sourceY = lineConfig.sourceY;
      if (IS_HIDPI) {
        sourceX *= 2;
        sourceY *= 2;
      }
      this.spritePos = { x: sourceX, y: sourceY };
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.dimensions = { width: lineConfig.width, height: lineConfig.height };
      this.imageSpriteProvider = imageSpriteProvider;
      this.sourceXPos = [this.spritePos.x, this.spritePos.x + this.dimensions.width];
      this.xPos = [0, this.dimensions.width];
      this.yPos = lineConfig.yPos;
      this.sourceDimensions = { height: lineConfig.height, width: lineConfig.width };
      if (IS_HIDPI) {
        this.sourceDimensions.width = lineConfig.width * 2;
        this.sourceDimensions.height = lineConfig.height * 2;
      }
      this.draw();
    }
    getRandomType() {
      return Math.random() > this.bumpThreshold ? this.dimensions.width : 0;
    }
    draw() {
      const runnerImageSprite = this.imageSpriteProvider.getRunnerImageSprite();
      assert(runnerImageSprite);
      this.canvasCtx.drawImage(
        runnerImageSprite,
        this.sourceXPos[0],
        this.spritePos.y,
        this.sourceDimensions.width,
        this.sourceDimensions.height,
        this.xPos[0],
        this.yPos,
        this.dimensions.width,
        this.dimensions.height,
      );
      this.canvasCtx.drawImage(
        runnerImageSprite,
        this.sourceXPos[1],
        this.spritePos.y,
        this.sourceDimensions.width,
        this.sourceDimensions.height,
        this.xPos[1],
        this.yPos,
        this.dimensions.width,
        this.dimensions.height,
      );
    }
    updatexPos(pos, increment) {
      const line1 = pos;
      const line2 = pos === 0 ? 1 : 0;
      this.xPos[line1] -= increment;
      this.xPos[line2] = this.xPos[line1] + this.dimensions.width;
      if (this.xPos[line1] <= -this.dimensions.width) {
        this.xPos[line1] += this.dimensions.width * 2;
        this.xPos[line2] = this.xPos[line1] - this.dimensions.width;
        this.sourceXPos[line1] = this.getRandomType() + this.spritePos.x;
      }
    }
    update(deltaTime, speed) {
      const increment = Math.floor(speed * (FPS / 1e3) * deltaTime);
      this.updatexPos(this.xPos[0] <= 0 ? 0 : 1, increment);
      this.draw();
    }
    reset() {
      this.xPos[0] = 0;
      this.xPos[1] = this.dimensions.width;
    }
  }
  const PHASES = [140, 120, 100, 60, 40, 20, 0];
  var Config;
  (function (Config) {
    Config[(Config["FADE_SPEED"] = 0.035)] = "FADE_SPEED";
    Config[(Config["HEIGHT"] = 40)] = "HEIGHT";
    Config[(Config["MOON_SPEED"] = 0.25)] = "MOON_SPEED";
    Config[(Config["NUM_STARS"] = 2)] = "NUM_STARS";
    Config[(Config["STAR_SIZE"] = 9)] = "STAR_SIZE";
    Config[(Config["STAR_SPEED"] = 0.3)] = "STAR_SPEED";
    Config[(Config["STAR_MAX_Y"] = 70)] = "STAR_MAX_Y";
    Config[(Config["WIDTH"] = 20)] = "WIDTH";
  })(Config || (Config = {}));
  class NightMode {
    spritePos;
    canvasCtx;
    xPos = 0;
    yPos = 30;
    currentPhase = 0;
    opacity = 0;
    containerWidth;
    stars = new Array(Config.NUM_STARS);
    drawStars = false;
    imageSpriteProvider;
    constructor(canvas, spritePos, containerWidth, imageSpriteProvider) {
      this.spritePos = spritePos;
      this.imageSpriteProvider = imageSpriteProvider;
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.containerWidth = containerWidth;
      this.placeStars();
    }
    update(activated) {
      if (activated && this.opacity === 0) {
        this.currentPhase++;
        if (this.currentPhase >= PHASES.length) {
          this.currentPhase = 0;
        }
      }
      if (activated && (this.opacity < 1 || this.opacity === 0)) {
        this.opacity += Config.FADE_SPEED;
      } else if (this.opacity > 0) {
        this.opacity -= Config.FADE_SPEED;
      }
      if (this.opacity > 0) {
        this.xPos = this.updateXpos(this.xPos, Config.MOON_SPEED);
        if (this.drawStars) {
          for (let i = 0; i < Config.NUM_STARS; i++) {
            const star = this.stars[i];
            assert(star);
            star.x = this.updateXpos(star.x, Config.STAR_SPEED);
          }
        }
        this.draw();
      } else {
        this.opacity = 0;
        this.placeStars();
      }
      this.drawStars = true;
    }
    updateXpos(currentPos, speed) {
      if (currentPos < -Config.WIDTH) {
        currentPos = this.containerWidth;
      } else {
        currentPos -= speed;
      }
      return currentPos;
    }
    draw() {
      let moonSourceWidth = this.currentPhase === 3 ? Config.WIDTH * 2 : Config.WIDTH;
      let moonSourceHeight = Config.HEIGHT;
      const currentPhaseSpritePosition = PHASES[this.currentPhase];
      assert(currentPhaseSpritePosition !== undefined);
      let moonSourceX = this.spritePos.x + currentPhaseSpritePosition;
      const moonOutputWidth = moonSourceWidth;
      let starSize = Config.STAR_SIZE;
      let starSourceX = spriteDefinitionByType.original.ldpi.star.x;
      const runnerOrigImageSprite = this.imageSpriteProvider.getOrigImageSprite();
      assert(runnerOrigImageSprite);
      if (IS_HIDPI) {
        moonSourceWidth *= 2;
        moonSourceHeight *= 2;
        moonSourceX = this.spritePos.x + currentPhaseSpritePosition * 2;
        starSize *= 2;
        starSourceX = spriteDefinitionByType.original.hdpi.star.x;
      }
      this.canvasCtx.save();
      this.canvasCtx.globalAlpha = this.opacity;
      if (this.drawStars) {
        for (const star of this.stars) {
          this.canvasCtx.drawImage(
            runnerOrigImageSprite,
            starSourceX,
            star.sourceY,
            starSize,
            starSize,
            Math.round(star.x),
            star.y,
            Config.STAR_SIZE,
            Config.STAR_SIZE,
          );
        }
      }
      this.canvasCtx.drawImage(
        runnerOrigImageSprite,
        moonSourceX,
        this.spritePos.y,
        moonSourceWidth,
        moonSourceHeight,
        Math.round(this.xPos),
        this.yPos,
        moonOutputWidth,
        Config.HEIGHT,
      );
      this.canvasCtx.globalAlpha = 1;
      this.canvasCtx.restore();
    }
    placeStars() {
      const segmentSize = Math.round(this.containerWidth / Config.NUM_STARS);
      for (let i = 0; i < Config.NUM_STARS; i++) {
        const starPosition = {
          x: getRandomNum(segmentSize * i, segmentSize * (i + 1)),
          y: getRandomNum(0, Config.STAR_MAX_Y),
          sourceY: 0,
        };
        if (IS_HIDPI) {
          starPosition.sourceY =
            spriteDefinitionByType.original.hdpi.star.y + Config.STAR_SIZE * 2 * i;
        } else {
          starPosition.sourceY = spriteDefinitionByType.original.ldpi.star.y + Config.STAR_SIZE * i;
        }
        this.stars[i] = starPosition;
      }
    }
    reset() {
      this.currentPhase = 0;
      this.opacity = 0;
      this.update(false);
    }
  }
  let maxGapCoefficient = 1.5;
  let maxObstacleLength = 3;
  function setMaxGapCoefficient(coefficient) {
    maxGapCoefficient = coefficient;
  }
  function setMaxObstacleLength(length) {
    maxObstacleLength = length;
  }
  class Obstacle {
    collisionBoxes = [];
    followingObstacleCreated = false;
    gap = 0;
    jumpAlerted = false;
    remove = false;
    size;
    width = 0;
    xPos;
    yPos = 0;
    typeConfig;
    canvasCtx;
    spritePos;
    gapCoefficient;
    speedOffset = 0;
    altGameModeActive;
    imageSprite;
    currentFrame = 0;
    timer = 0;
    resourceProvider;
    constructor(
      canvasCtx,
      type,
      spriteImgPos,
      dimensions,
      gapCoefficient,
      speed,
      xOffset = 0,
      resourceProvider,
      isAltGameMode = false,
    ) {
      this.canvasCtx = canvasCtx;
      this.spritePos = spriteImgPos;
      this.typeConfig = type;
      this.resourceProvider = resourceProvider;
      this.gapCoefficient = this.resourceProvider.hasSlowdown ? gapCoefficient * 2 : gapCoefficient;
      this.size = getRandomNum(1, maxObstacleLength);
      this.xPos = dimensions.width + xOffset;
      this.altGameModeActive = isAltGameMode;
      const imageSprite =
        this.typeConfig.type === "collectable"
          ? this.resourceProvider.getAltCommonImageSprite()
          : this.altGameModeActive
            ? this.resourceProvider.getRunnerAltGameImageSprite()
            : this.resourceProvider.getRunnerImageSprite();
      assert(imageSprite);
      this.imageSprite = imageSprite;
      this.init(speed);
    }
    init(speed) {
      this.cloneCollisionBoxes();
      if (this.size > 1 && this.typeConfig.multipleSpeed > speed) {
        this.size = 1;
      }
      this.width = this.typeConfig.width * this.size;
      if (Array.isArray(this.typeConfig.yPos)) {
        assert(Array.isArray(this.typeConfig.yPosMobile));
        const yPosConfig = IS_MOBILE ? this.typeConfig.yPosMobile : this.typeConfig.yPos;
        const randomYPos = yPosConfig[getRandomNum(0, yPosConfig.length - 1)];
        assert(randomYPos);
        this.yPos = randomYPos;
      } else {
        this.yPos = this.typeConfig.yPos;
      }
      this.draw();
      if (this.size > 1) {
        assert(this.collisionBoxes.length >= 3);
        this.collisionBoxes[1].width =
          this.width - this.collisionBoxes[0].width - this.collisionBoxes[2].width;
        this.collisionBoxes[2].x = this.width - this.collisionBoxes[2].width;
      }
      if (this.typeConfig.speedOffset) {
        this.speedOffset =
          Math.random() > 0.5 ? this.typeConfig.speedOffset : -this.typeConfig.speedOffset;
      }
      this.gap = this.getGap(this.gapCoefficient, speed);
      if (this.resourceProvider.hasAudioCues) {
        this.gap *= 2;
      }
    }
    draw() {
      let sourceWidth = this.typeConfig.width;
      let sourceHeight = this.typeConfig.height;
      if (IS_HIDPI) {
        sourceWidth = sourceWidth * 2;
        sourceHeight = sourceHeight * 2;
      }
      let sourceX = sourceWidth * this.size * (0.5 * (this.size - 1)) + this.spritePos.x;
      if (this.currentFrame > 0) {
        sourceX += sourceWidth * this.currentFrame;
      }
      this.canvasCtx.drawImage(
        this.imageSprite,
        sourceX,
        this.spritePos.y,
        sourceWidth * this.size,
        sourceHeight,
        this.xPos,
        this.yPos,
        this.typeConfig.width * this.size,
        this.typeConfig.height,
      );
    }
    update(deltaTime, speed) {
      if (!this.remove) {
        if (this.typeConfig.speedOffset) {
          speed += this.speedOffset;
        }
        this.xPos -= Math.floor(((speed * FPS) / 1e3) * deltaTime);
        if (this.typeConfig.numFrames) {
          assert(this.typeConfig.frameRate);
          this.timer += deltaTime;
          if (this.timer >= this.typeConfig.frameRate) {
            this.currentFrame =
              this.currentFrame === this.typeConfig.numFrames - 1 ? 0 : this.currentFrame + 1;
            this.timer = 0;
          }
        }
        this.draw();
        if (!this.isVisible()) {
          this.remove = true;
        }
      }
    }
    getGap(gapCoefficient, speed) {
      const minGap = Math.round(this.width * speed + this.typeConfig.minGap * gapCoefficient);
      const maxGap = Math.round(minGap * maxGapCoefficient);
      return getRandomNum(minGap, maxGap);
    }
    isVisible() {
      return this.xPos + this.width > 0;
    }
    cloneCollisionBoxes() {
      const collisionBoxes = this.typeConfig.collisionBoxes;
      for (let i = collisionBoxes.length - 1; i >= 0; i--) {
        this.collisionBoxes[i] = new CollisionBox(
          collisionBoxes[i].x,
          collisionBoxes[i].y,
          collisionBoxes[i].width,
          collisionBoxes[i].height,
        );
      }
    }
  }
  class Horizon {
    obstacles = [];
    canvas;
    canvasCtx;
    config = horizonConfig;
    dimensions;
    gapCoefficient;
    resourceProvider;
    obstacleHistory = [];
    cloudFrequency;
    spritePos;
    nightMode;
    altGameModeActive = false;
    obstacleTypes = [];
    clouds = [];
    cloudSpeed;
    backgroundEls = [];
    lastEl = null;
    horizonLines = [];
    constructor(canvas, spritePos, dimensions, gapCoefficient, resourceProvider) {
      this.canvas = canvas;
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.dimensions = dimensions;
      this.gapCoefficient = gapCoefficient;
      this.resourceProvider = resourceProvider;
      this.cloudFrequency = this.config.CLOUD_FREQUENCY;
      this.spritePos = spritePos;
      this.cloudSpeed = this.config.BG_CLOUD_SPEED;
      // Phase 1.5: clone the obstacle types so speed modes can be switched back and forth.
      this.obstacleTypes = spriteDefinitionByType.original.obstacles.map((type) =>
        Object.assign({}, type, { yPos: Array.isArray(type.yPos) ? type.yPos.slice() : type.yPos }),
      );
      this.addCloud();
      const runnerSpriteDefinition = this.resourceProvider.getSpriteDefinition();
      assert(runnerSpriteDefinition);
      for (let i = 0; i < runnerSpriteDefinition.lines.length; i++) {
        this.horizonLines.push(
          new HorizonLine(this.canvas, runnerSpriteDefinition.lines[i], this.resourceProvider),
        );
      }
      this.nightMode = new NightMode(
        this.canvas,
        this.spritePos.moon,
        this.dimensions.height,
        this.resourceProvider,
      );
    }
    adjustObstacleSpeed() {
      // Phase 1.5: always recompute from the pristine definitions, so switching
      // normal -> slow -> normal is lossless (Chrome's version divided in place).
      const baseTypes = spriteDefinitionByType.original.obstacles;
      for (let i = 0; i < this.obstacleTypes.length; i++) {
        const baseType = baseTypes[i];
        const type = this.obstacleTypes[i];
        if (!baseType) continue;
        type.multipleSpeed = baseType.multipleSpeed;
        type.minGap = baseType.minGap;
        type.minSpeed = baseType.minSpeed;
        type.yPos = Array.isArray(baseType.yPos) ? baseType.yPos.slice() : baseType.yPos;
        if (this.resourceProvider.hasSlowdown) {
          type.multipleSpeed = type.multipleSpeed / 2;
          type.minGap *= 1.5;
          type.minSpeed = type.minSpeed / 2;
          if (Array.isArray(type.yPos) && type.yPos.length > 1) {
            type.yPos = type.yPos[0];
          }
        }
      }
    }
    enableAltGameMode(spritePos) {
      const runnerSpriteDefinition = this.resourceProvider.getSpriteDefinition();
      assert(runnerSpriteDefinition);
      this.clouds = [];
      this.backgroundEls = [];
      this.altGameModeActive = true;
      this.spritePos = spritePos;
      this.obstacleTypes = runnerSpriteDefinition.obstacles;
      this.adjustObstacleSpeed();
      setMaxGapCoefficient(runnerSpriteDefinition.maxGapCoefficient);
      setMaxObstacleLength(runnerSpriteDefinition.maxObstacleLength);
      setGlobalConfig(runnerSpriteDefinition.backgroundElConfig);
      this.horizonLines = [];
      for (let i = 0; i < runnerSpriteDefinition.lines.length; i++) {
        this.horizonLines.push(
          new HorizonLine(this.canvas, runnerSpriteDefinition.lines[i], this.resourceProvider),
        );
      }
      this.reset();
    }
    update(deltaTime, currentSpeed, updateObstacles, showNightMode) {
      const runnerSpriteDefinition = this.resourceProvider.getSpriteDefinition();
      assert(runnerSpriteDefinition);
      if (this.altGameModeActive) {
        this.updateBackgroundEls(deltaTime);
      }
      for (const line of this.horizonLines) {
        line.update(deltaTime, currentSpeed);
      }
      if (!this.altGameModeActive || runnerSpriteDefinition.hasClouds) {
        this.nightMode.update(showNightMode);
        this.updateClouds(deltaTime, currentSpeed);
      }
      if (updateObstacles) {
        this.updateObstacles(deltaTime, currentSpeed);
      }
    }
    updateBackgroundEl(elSpeed, bgElArray, maxBgEl, bgElAddFunction, frequency) {
      const numElements = bgElArray.length;
      if (!numElements) {
        bgElAddFunction();
        return;
      }
      for (let i = numElements - 1; i >= 0; i--) {
        bgElArray[i].update(elSpeed);
      }
      const lastEl = bgElArray.at(-1);
      if (
        numElements < maxBgEl &&
        this.dimensions.width - lastEl.xPos > lastEl.gap &&
        frequency > Math.random()
      ) {
        bgElAddFunction();
      }
    }
    updateClouds(deltaTime, speed) {
      const elSpeed = (this.cloudSpeed / 1e3) * deltaTime * speed;
      this.updateBackgroundEl(
        elSpeed,
        this.clouds,
        this.config.MAX_CLOUDS,
        this.addCloud.bind(this),
        this.cloudFrequency,
      );
      this.clouds = this.clouds.filter((obj) => !obj.remove);
    }
    updateBackgroundEls(deltaTime) {
      this.updateBackgroundEl(
        deltaTime,
        this.backgroundEls,
        getGlobalConfig().maxBgEls,
        this.addBackgroundEl.bind(this),
        this.cloudFrequency,
      );
      this.backgroundEls = this.backgroundEls.filter((obj) => !obj.remove);
    }
    updateObstacles(deltaTime, currentSpeed) {
      const updatedObstacles = this.obstacles.slice(0);
      for (const obstacle of this.obstacles) {
        obstacle.update(deltaTime, currentSpeed);
        if (obstacle.remove) {
          updatedObstacles.shift();
        }
      }
      this.obstacles = updatedObstacles;
      if (this.obstacles.length > 0) {
        const lastObstacle = this.obstacles.at(-1);
        if (
          lastObstacle &&
          !lastObstacle.followingObstacleCreated &&
          lastObstacle.isVisible() &&
          lastObstacle.xPos + lastObstacle.width + lastObstacle.gap < this.dimensions.width
        ) {
          this.addNewObstacle(currentSpeed);
          lastObstacle.followingObstacleCreated = true;
        }
      } else {
        this.addNewObstacle(currentSpeed);
      }
    }
    removeFirstObstacle() {
      this.obstacles.shift();
    }
    addNewObstacle(currentSpeed) {
      const obstacleCount =
        this.obstacleTypes[this.obstacleTypes.length - 1].type !== "collectable" ||
        (this.resourceProvider.isAltGameModeEnabled() && !this.altGameModeActive) ||
        this.altGameModeActive
          ? this.obstacleTypes.length - 1
          : this.obstacleTypes.length - 2;
      const obstacleTypeIndex = obstacleCount > 0 ? getRandomNum(0, obstacleCount) : 0;
      const obstacleType = this.obstacleTypes[obstacleTypeIndex];
      if (
        (obstacleCount > 0 && this.duplicateObstacleCheck(obstacleType.type)) ||
        currentSpeed < obstacleType.minSpeed
      ) {
        this.addNewObstacle(currentSpeed);
      } else {
        const obstacleSpritePos = this.spritePos[obstacleType.type];
        this.obstacles.push(
          new Obstacle(
            this.canvasCtx,
            obstacleType,
            obstacleSpritePos,
            this.dimensions,
            this.gapCoefficient,
            currentSpeed,
            obstacleType.width,
            this.resourceProvider,
            this.altGameModeActive,
          ),
        );
        this.obstacleHistory.unshift(obstacleType.type);
        if (this.obstacleHistory.length > 1) {
          const maxObstacleDuplicationValue =
            this.resourceProvider.getConfig().maxObstacleDuplication;
          assert(maxObstacleDuplicationValue);
          this.obstacleHistory.splice(maxObstacleDuplicationValue);
        }
      }
    }
    duplicateObstacleCheck(nextObstacleType) {
      let duplicateCount = 0;
      for (const obstacle of this.obstacleHistory) {
        duplicateCount = obstacle === nextObstacleType ? duplicateCount + 1 : 0;
      }
      const maxObstacleDuplicationValue = this.resourceProvider.getConfig().maxObstacleDuplication;
      assert(maxObstacleDuplicationValue);
      return duplicateCount >= maxObstacleDuplicationValue;
    }
    reset() {
      this.obstacles = [];
      for (let l = 0; l < this.horizonLines.length; l++) {
        this.horizonLines[l].reset();
      }
      this.nightMode.reset();
    }
    resize(width, height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    addCloud() {
      this.clouds.push(
        new Cloud(this.canvas, this.spritePos.cloud, this.dimensions.width, this.resourceProvider),
      );
    }
    addBackgroundEl() {
      const runnerSpriteDefinition = this.resourceProvider.getSpriteDefinition();
      assert(runnerSpriteDefinition);
      const backgroundElTypes = Object.keys(runnerSpriteDefinition.backgroundEl);
      if (backgroundElTypes.length > 0) {
        let index = getRandomNum(0, backgroundElTypes.length - 1);
        let type = backgroundElTypes[index];
        while (type === this.lastEl && backgroundElTypes.length > 1) {
          index = getRandomNum(0, backgroundElTypes.length - 1);
          type = backgroundElTypes[index];
        }
        this.lastEl = type;
        this.backgroundEls.push(
          new BackgroundEl(
            this.canvas,
            this.spritePos.backgroundEl,
            this.dimensions.width,
            type,
            this.resourceProvider,
          ),
        );
      }
    }
  }
  const horizonConfig = {
    BG_CLOUD_SPEED: 0.2,
    BUMPY_THRESHOLD: 0.3,
    CLOUD_FREQUENCY: 0.5,
    HORIZON_HEIGHT: 16,
    MAX_CLOUDS: 6,
  };
  const defaultTrexConfig = {
    dropVelocity: -5,
    flashOff: 175,
    flashOn: 100,
    height: 47,
    heightDuck: 25,
    introDuration: 1500,
    speedDropCoefficient: 3,
    spriteWidth: 262,
    startXPos: 50,
    width: 44,
    widthDuck: 59,
    invertJump: false,
  };
  const slowJumpConfig = {
    gravity: 0.25,
    maxJumpHeight: 50,
    minJumpHeight: 45,
    initialJumpVelocity: -20,
  };
  const normalJumpConfig = {
    gravity: 0.6,
    maxJumpHeight: 30,
    minJumpHeight: 30,
    initialJumpVelocity: -10,
  };
  const collisionBoxes = {
    ducking: [new CollisionBox(1, 18, 55, 25)],
    running: [
      new CollisionBox(22, 0, 17, 16),
      new CollisionBox(1, 18, 30, 9),
      new CollisionBox(10, 35, 14, 8),
      new CollisionBox(1, 24, 29, 5),
      new CollisionBox(5, 30, 21, 4),
      new CollisionBox(9, 34, 15, 4),
    ],
  };
  var Status;
  (function (Status) {
    Status[(Status["CRASHED"] = 0)] = "CRASHED";
    Status[(Status["DUCKING"] = 1)] = "DUCKING";
    Status[(Status["JUMPING"] = 2)] = "JUMPING";
    Status[(Status["RUNNING"] = 3)] = "RUNNING";
    Status[(Status["WAITING"] = 4)] = "WAITING";
  })(Status || (Status = {}));
  const BLINK_TIMING = 7e3;
  const animFrames = {
    [Status.WAITING]: { frames: [44, 0], msPerFrame: 1e3 / 3 },
    [Status.RUNNING]: { frames: [88, 132], msPerFrame: 1e3 / 12 },
    [Status.CRASHED]: { frames: [220], msPerFrame: 1e3 / 60 },
    [Status.JUMPING]: { frames: [0], msPerFrame: 1e3 / 60 },
    [Status.DUCKING]: { frames: [264, 323], msPerFrame: 1e3 / 8 },
  };
  class Trex {
    config;
    playingIntro = false;
    xPos = 0;
    yPos = 0;
    jumpCount = 0;
    ducking = false;
    blinkCount = 0;
    jumping = false;
    speedDrop = false;
    canvasCtx;
    spritePos;
    xInitialPos = 0;
    groundYPos = 0;
    currentFrame = 0;
    currentAnimFrames = [];
    blinkDelay = 0;
    animStartTime = 0;
    timer = 0;
    msPerFrame = 1e3 / FPS;
    status = Status.WAITING;
    jumpVelocity = 0;
    reachedMinHeight = false;
    altGameModeEnabled = false;
    flashing = false;
    minJumpHeight;
    resourceProvider;
    constructor(canvas, spritePos, resourceProvider) {
      const canvasContext = canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.spritePos = spritePos;
      this.resourceProvider = resourceProvider;
      this.config = Object.assign(defaultTrexConfig, normalJumpConfig);
      const runnerDefaultDimensions = DEFAULT_DIMENSIONS;
      const runnerBottomPadding = this.resourceProvider.getConfig().bottomPad;
      assert(runnerDefaultDimensions);
      assert(runnerBottomPadding);
      this.groundYPos = runnerDefaultDimensions.height - this.config.height - runnerBottomPadding;
      this.yPos = this.groundYPos;
      this.minJumpHeight = this.groundYPos - this.config.minJumpHeight;
      this.draw(0, 0);
      this.update(0, Status.WAITING);
    }
    enableSlowConfig() {
      const jumpConfig = this.resourceProvider.hasSlowdown ? slowJumpConfig : normalJumpConfig;
      this.config = Object.assign(defaultTrexConfig, jumpConfig);
      this.adjustAltGameConfigForSlowSpeed();
    }
    enableAltGameMode(spritePos) {
      this.altGameModeEnabled = true;
      this.spritePos = spritePos;
      const spriteDefinition = this.resourceProvider.getSpriteDefinition();
      assert(spriteDefinition);
      const tRexSpriteDefinition = spriteDefinition.tRex;
      assert(tRexSpriteDefinition.running1);
      const runnerDefaultDimensions = DEFAULT_DIMENSIONS;
      animFrames[Status.RUNNING].frames = [
        tRexSpriteDefinition.running1.x,
        tRexSpriteDefinition.running2.x,
      ];
      animFrames[Status.CRASHED].frames = [tRexSpriteDefinition.crashed.x];
      if (typeof tRexSpriteDefinition.jumping.x === "object") {
        animFrames[Status.JUMPING].frames = tRexSpriteDefinition.jumping.x;
      } else {
        animFrames[Status.JUMPING].frames = [tRexSpriteDefinition.jumping.x];
      }
      animFrames[Status.DUCKING].frames = [
        tRexSpriteDefinition.ducking1.x,
        tRexSpriteDefinition.ducking2.x,
      ];
      this.config.gravity = tRexSpriteDefinition.gravity || this.config.gravity;
      ((this.config.height = tRexSpriteDefinition.running1.h),
        (this.config.initialJumpVelocity = tRexSpriteDefinition.initialJumpVelocity));
      this.config.maxJumpHeight = tRexSpriteDefinition.maxJumpHeight;
      this.config.minJumpHeight = tRexSpriteDefinition.minJumpHeight;
      this.config.width = tRexSpriteDefinition.running1.w;
      this.config.widthCrashed = tRexSpriteDefinition.crashed.w;
      this.config.widthJump = tRexSpriteDefinition.jumping.w;
      this.config.invertJump = tRexSpriteDefinition.invertJump;
      this.adjustAltGameConfigForSlowSpeed(tRexSpriteDefinition.gravity);
      this.groundYPos =
        runnerDefaultDimensions.height - this.config.height - spriteDefinition.bottomPad;
      this.yPos = this.groundYPos;
      this.reset();
    }
    adjustAltGameConfigForSlowSpeed(gravityValue) {
      if (this.resourceProvider.hasSlowdown) {
        if (gravityValue) {
          this.config.gravity = gravityValue / 1.5;
        }
        this.config.minJumpHeight *= 1.5;
        this.config.maxJumpHeight *= 1.5;
        this.config.initialJumpVelocity *= 1.5;
      }
    }
    setFlashing(status) {
      this.flashing = status;
    }
    setJumpVelocity(setting) {
      this.config.initialJumpVelocity = -setting;
      this.config.dropVelocity = -setting / 2;
    }
    update(deltaTime, status) {
      this.timer += deltaTime;
      if (status !== undefined) {
        this.status = status;
        this.currentFrame = 0;
        this.msPerFrame = animFrames[status].msPerFrame;
        this.currentAnimFrames = animFrames[status].frames;
        if (status === Status.WAITING) {
          this.animStartTime = getTimeStamp();
          this.setBlinkDelay();
        }
      }
      if (this.playingIntro && this.xPos < this.config.startXPos) {
        this.xPos += Math.round((this.config.startXPos / this.config.introDuration) * deltaTime);
        this.xInitialPos = this.xPos;
      }
      if (this.status === Status.WAITING) {
        this.blink(getTimeStamp());
      } else {
        this.draw(this.currentAnimFrames[this.currentFrame], 0);
      }
      if (!this.flashing && this.timer >= this.msPerFrame) {
        this.currentFrame =
          this.currentFrame === this.currentAnimFrames.length - 1 ? 0 : this.currentFrame + 1;
        this.timer = 0;
      }
      if (this.speedDrop && this.yPos === this.groundYPos) {
        this.speedDrop = false;
        this.setDuck(true);
      }
    }
    draw(x, y) {
      let sourceX = x;
      let sourceY = y;
      let sourceWidth =
        this.ducking && this.status !== Status.CRASHED ? this.config.widthDuck : this.config.width;
      let sourceHeight = this.config.height;
      const outputHeight = sourceHeight;
      if (this.altGameModeEnabled) {
        assert(this.config.widthCrashed);
      }
      const outputWidth =
        this.altGameModeEnabled && this.status === Status.CRASHED
          ? this.config.widthCrashed
          : this.config.width;
      const runnerImageSprite = this.resourceProvider.getRunnerImageSprite();
      assert(runnerImageSprite);
      if (this.altGameModeEnabled) {
        if (this.jumping && this.status !== Status.CRASHED) {
          assert(this.config.widthJump);
          sourceWidth = this.config.widthJump;
        } else if (this.status === Status.CRASHED) {
          assert(this.config.widthCrashed);
          sourceWidth = this.config.widthCrashed;
        }
      }
      if (IS_HIDPI) {
        sourceX *= 2;
        sourceY *= 2;
        sourceWidth *= 2;
        sourceHeight *= 2;
      }
      sourceX += this.spritePos.x;
      sourceY += this.spritePos.y;
      if (this.flashing) {
        if (this.timer < this.config.flashOn) {
          this.canvasCtx.globalAlpha = 0.5;
        } else if (this.timer > this.config.flashOff) {
          this.timer = 0;
        }
      }
      if (this.ducking && this.status !== Status.CRASHED) {
        this.canvasCtx.drawImage(
          runnerImageSprite,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          this.xPos,
          this.yPos,
          this.config.widthDuck,
          outputHeight,
        );
      } else if (this.altGameModeEnabled && this.jumping && this.status !== Status.CRASHED) {
        assert(this.config.widthJump);
        const spriteDefinition = this.resourceProvider.getSpriteDefinition();
        assert(spriteDefinition);
        assert(spriteDefinition.tRex);
        const jumpOffset = spriteDefinition.tRex.jumping.xOffset * (IS_HIDPI ? 2 : 1);
        this.canvasCtx.drawImage(
          runnerImageSprite,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          this.xPos - jumpOffset,
          this.yPos,
          this.config.widthJump,
          outputHeight,
        );
      } else {
        if (this.ducking && this.status === Status.CRASHED) {
          this.xPos++;
        }
        this.canvasCtx.drawImage(
          runnerImageSprite,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          this.xPos,
          this.yPos,
          outputWidth,
          outputHeight,
        );
      }
      this.canvasCtx.globalAlpha = 1;
    }
    setBlinkDelay() {
      this.blinkDelay = Math.ceil(Math.random() * BLINK_TIMING);
    }
    blink(time) {
      const deltaTime = time - this.animStartTime;
      if (deltaTime >= this.blinkDelay) {
        this.draw(this.currentAnimFrames[this.currentFrame], 0);
        if (this.currentFrame === 1) {
          this.setBlinkDelay();
          this.animStartTime = time;
          this.blinkCount++;
        }
      }
    }
    startJump(speed) {
      if (!this.jumping) {
        this.update(0, Status.JUMPING);
        this.jumpVelocity = this.config.initialJumpVelocity - speed / 10;
        this.jumping = true;
        this.reachedMinHeight = false;
        this.speedDrop = false;
        if (this.config.invertJump) {
          this.minJumpHeight = this.groundYPos + this.config.minJumpHeight;
        }
      }
    }
    endJump() {
      if (this.reachedMinHeight && this.jumpVelocity < this.config.dropVelocity) {
        this.jumpVelocity = this.config.dropVelocity;
      }
    }
    updateJump(deltaTime) {
      const msPerFrame = animFrames[this.status].msPerFrame;
      const framesElapsed = deltaTime / msPerFrame;
      if (this.speedDrop) {
        this.yPos += Math.round(
          this.jumpVelocity * this.config.speedDropCoefficient * framesElapsed,
        );
      } else if (this.config.invertJump) {
        this.yPos -= Math.round(this.jumpVelocity * framesElapsed);
      } else {
        this.yPos += Math.round(this.jumpVelocity * framesElapsed);
      }
      this.jumpVelocity += this.config.gravity * framesElapsed;
      if (
        (this.config.invertJump && this.yPos > this.minJumpHeight) ||
        (!this.config.invertJump && this.yPos < this.minJumpHeight) ||
        this.speedDrop
      ) {
        this.reachedMinHeight = true;
      }
      if (
        (this.config.invertJump && this.yPos > -this.config.maxJumpHeight) ||
        (!this.config.invertJump && this.yPos < this.config.maxJumpHeight) ||
        this.speedDrop
      ) {
        this.endJump();
      }
      if (
        (this.config.invertJump && this.yPos < this.groundYPos) ||
        (!this.config.invertJump && this.yPos > this.groundYPos)
      ) {
        this.reset();
        this.jumpCount++;
        if (this.resourceProvider.hasAudioCues) {
          const generatedSoundFx = this.resourceProvider.getGeneratedSoundFx();
          assert(generatedSoundFx);
          generatedSoundFx.loopFootSteps();
        }
      }
    }
    setSpeedDrop() {
      this.speedDrop = true;
      this.jumpVelocity = 1;
    }
    setDuck(isDucking) {
      if (isDucking && this.status !== Status.DUCKING) {
        this.update(0, Status.DUCKING);
        this.ducking = true;
      } else if (this.status === Status.DUCKING) {
        this.update(0, Status.RUNNING);
        this.ducking = false;
      }
    }
    reset() {
      this.xPos = this.xInitialPos;
      this.yPos = this.groundYPos;
      this.jumpVelocity = 0;
      this.jumping = false;
      this.ducking = false;
      this.update(0, Status.RUNNING);
      this.speedDrop = false;
      this.jumpCount = 0;
    }
    getCollisionBoxes() {
      return this.ducking ? collisionBoxes.ducking : collisionBoxes.running;
    }
  }
  var A11yStrings;
  (function (A11yStrings) {
    A11yStrings["ARIA_LABEL"] = "dinoGameA11yAriaLabel";
    A11yStrings["DESCRIPTION"] = "dinoGameA11yDescription";
    A11yStrings["GAME_OVER"] = "dinoGameA11yGameOver";
    A11yStrings["HIGH_SCORE"] = "dinoGameA11yHighScore";
    A11yStrings["JUMP"] = "dinoGameA11yJump";
    A11yStrings["STARTED"] = "dinoGameA11yStartGame";
    A11yStrings["SPEED_LABEL"] = "dinoGameA11ySpeedToggle";
  })(A11yStrings || (A11yStrings = {}));
  const defaultBaseConfig = {
    audiocueProximityThreshold: 190,
    audiocueProximityThresholdMobileA11y: 250,
    bgCloudSpeed: 0.2,
    bottomPad: 10,
    canvasInViewOffset: -10,
    clearTime: 3e3,
    cloudFrequency: 0.5,
    fadeDuration: 1,
    flashDuration: 1e3,
    gameoverClearTime: 1200,
    initialJumpVelocity: 12,
    invertFadeDuration: 12e3,
    maxBlinkCount: 3,
    maxClouds: 6,
    maxObstacleLength: 3,
    maxObstacleDuplication: 2,
    resourceTemplateId: "audio-resources",
    speed: 6,
    speedDropCoefficient: 3,
    arcadeModeInitialTopPosition: 35,
    arcadeModeTopPositionPercent: 0.1,
  };
  const normalModeConfig = {
    acceleration: 0.001,
    audiocueProximityThreshold: 190,
    audiocueProximityThresholdMobileA11y: 250,
    gapCoefficient: 0.6,
    invertDistance: 700,
    maxSpeed: 13,
    mobileSpeedCoefficient: 1.2,
    speed: 6,
  };
  const slowModeConfig = {
    acceleration: 5e-4,
    audiocueProximityThreshold: 170,
    audiocueProximityThresholdMobileA11y: 220,
    gapCoefficient: 0.3,
    invertDistance: 350,
    maxSpeed: 9,
    mobileSpeedCoefficient: 1.5,
    speed: 4.2,
  };
  // Phase 1.5: an extra-gentle speed mode for new players and motor accessibility.
  const gentleModeConfig = {
    acceleration: 3e-4,
    audiocueProximityThreshold: 140,
    audiocueProximityThresholdMobileA11y: 190,
    // Effective gap coefficient is doubled while slowdown is on, so 0.45
    // gives obstacles 1.5x wider gaps than "slow" on top of the 1.5x minGap.
    gapCoefficient: 0.45,
    invertDistance: 350,
    maxSpeed: 7.5,
    mobileSpeedCoefficient: 1.6,
    speed: 3.6,
  };
  var RunnerClasses;
  (function (RunnerClasses) {
    RunnerClasses["ARCADE_MODE"] = "arcade-mode";
    RunnerClasses["CANVAS"] = "runner-canvas";
    RunnerClasses["CONTAINER"] = "runner-container";
    RunnerClasses["CRASHED"] = "crashed";
    RunnerClasses["ICON"] = "icon-offline";
    RunnerClasses["ICON_DISABLED"] = "icon-disabled";
    RunnerClasses["INVERTED"] = "inverted";
    RunnerClasses["SNACKBAR"] = "snackbar";
    RunnerClasses["SNACKBAR_SHOW"] = "snackbar-show";
    RunnerClasses["TOUCH_CONTROLLER"] = "controller";
  })(RunnerClasses || (RunnerClasses = {}));
  var RunnerSounds;
  (function (RunnerSounds) {
    RunnerSounds["BUTTON_PRESS"] = "offline-sound-press";
    RunnerSounds["HIT"] = "offline-sound-hit";
    RunnerSounds["SCORE"] = "offline-sound-reached";
  })(RunnerSounds || (RunnerSounds = {}));
  const runnerKeycodes = { jump: [38, 32], duck: [40], restart: [13], pause: [80] };
  // Phase 1.5: the accessibility layer (js/app.js) remaps these arrays at runtime.
  window.__dino15Keycodes = runnerKeycodes;
  var RunnerEvents;
  (function (RunnerEvents) {
    RunnerEvents["ANIM_END"] = "webkitAnimationEnd";
    RunnerEvents["CLICK"] = "click";
    RunnerEvents["KEYDOWN"] = "keydown";
    RunnerEvents["KEYUP"] = "keyup";
    RunnerEvents["POINTERDOWN"] = "pointerdown";
    RunnerEvents["POINTERUP"] = "pointerup";
    RunnerEvents["RESIZE"] = "resize";
    RunnerEvents["TOUCHEND"] = "touchend";
    RunnerEvents["TOUCHSTART"] = "touchstart";
    RunnerEvents["VISIBILITY"] = "visibilitychange";
    RunnerEvents["BLUR"] = "blur";
    RunnerEvents["FOCUS"] = "focus";
    RunnerEvents["LOAD"] = "load";
    RunnerEvents["GAMEPADCONNECTED"] = "gamepadconnected";
  })(RunnerEvents || (RunnerEvents = {}));
  let runnerInstance = null;
  const ARCADE_MODE_URL = "chrome://dino/";
  const RESOURCE_POSTFIX = "offline-resources-";
  class Runner {
    outerContainerEl;
    containerEl = null;
    touchController = null;
    canvas = null;
    canvasCtx = null;
    a11yStatusEl = null;
    slowSpeedCheckboxLabel = null;
    slowSpeedCheckbox = null;
    slowSpeedToggleEl = null;
    origImageSprite = null;
    altCommonImageSprite = null;
    altGameImageSprite = null;
    imageSprite = null;
    config;
    dimensions = DEFAULT_DIMENSIONS;
    gameType = null;
    spriteDefinition = spriteDefinitionByType.original;
    spriteDef = null;
    altGameModeActive = false;
    altGameModeFlashTimer = null;
    altGameAssetsFailedToLoad = false;
    fadeInTimer = 0;
    tRex = null;
    distanceMeter = null;
    gameOverPanel = null;
    horizon = null;
    msPerFrame = 1e3 / FPS;
    time = 0;
    distanceRan = 0;
    runningTime = 0;
    currentSpeed;
    resizeTimerId;
    raqId = 0;
    playCount = 0;
    isDisabled = loadTimeData.valueExists("disabledEasterEgg");
    activated = false;
    playing = false;
    playingIntro = false;
    crashed = false;
    paused = false;
    inverted = false;
    isDarkMode = false;
    updatePending = false;
    hasSlowdownInternal = false;
    hasAudioCuesInternal = false;
    // Phase 1.5 state
    ignoredKeys = new Set();
    manualPause = false;
    autoPaused = false;
    speedMode = "normal";
    lastRunNewRecord = false;
    highestScore = 0;
    syncHighestScore = false;
    invertTimer = 0;
    invertTrigger = false;
    soundFx = {};
    audioContext = null;
    generatedSoundFx = null;
    pollingGamepads = false;
    gamepadIndex;
    previousGamepad = null;
    static initializeInstance(outerContainerId, config) {
      assert(runnerInstance === null);
      runnerInstance = new Runner(outerContainerId, config);
      if (!runnerInstance.isDisabled) {
        runnerInstance.loadImages();
      }
      return runnerInstance;
    }
    static getInstance() {
      assert(runnerInstance);
      return runnerInstance;
    }
    constructor(outerContainerId, configParam) {
      const outerContainerElement = document.querySelector(outerContainerId);
      assert(outerContainerElement);
      this.outerContainerEl = outerContainerElement;
      this.config = configParam || Object.assign({}, defaultBaseConfig, normalModeConfig);
      this.currentSpeed = this.config.speed;
      if (this.isDisabled) {
        this.setupDisabledRunner();
        return;
      }
      if (this.isAltGameModeEnabled()) {
        this.initAltGameType();
      }
      window.initializeEasterEggHighScore = this.initializeHighScore.bind(this);
    }
    get hasSlowdown() {
      return this.hasSlowdownInternal;
    }
    get hasAudioCues() {
      return this.hasAudioCuesInternal;
    }
    isAltGameModeEnabled() {
      if (this.altGameAssetsFailedToLoad) {
        return false;
      }
      return loadTimeData.valueExists("enableAltGameMode");
    }
    getGeneratedSoundFx() {
      assert(this.generatedSoundFx);
      return this.generatedSoundFx;
    }
    getSpriteDefinition() {
      return this.spriteDefinition;
    }
    getOrigImageSprite() {
      assert(this.origImageSprite);
      return this.origImageSprite;
    }
    getRunnerImageSprite() {
      assert(this.imageSprite);
      return this.imageSprite;
    }
    getRunnerAltGameImageSprite() {
      return this.altGameImageSprite;
    }
    getAltCommonImageSprite() {
      return this.altCommonImageSprite;
    }
    getConfig() {
      return this.config;
    }
    initAltGameType() {
      assert(loadTimeData.valueExists("altGameType"));
      if (GAME_TYPE.length > 0) {
        const parsedValue = Number.parseInt(loadTimeData.getValue("altGameType"), 10);
        const type = GAME_TYPE[parsedValue - 1];
        this.gameType = type || null;
      }
    }
    setupDisabledRunner() {
      this.containerEl = document.createElement("div");
      this.containerEl.className = RunnerClasses.SNACKBAR;
      this.containerEl.textContent = loadTimeData.getValue("disabledEasterEgg");
      this.outerContainerEl.appendChild(this.containerEl);
      document.addEventListener(RunnerEvents.KEYDOWN, (e) => {
        if (runnerKeycodes.jump.includes(e.keyCode)) {
          assert(this.containerEl);
          this.containerEl.classList.add(RunnerClasses.SNACKBAR_SHOW);
          const iconElement = document.querySelector(".icon");
          assert(iconElement);
          iconElement.classList.add(RunnerClasses.ICON_DISABLED);
        }
      });
    }
    updateConfigSetting(setting, value) {
      this.config[setting] = value;
    }
    updateTrexConfigSetting(setting, value) {
      assert(this.tRex);
      switch (setting) {
        case "gravity":
        case "minJumpHeight":
        case "speedDropCoefficient":
          this.tRex.config[setting] = value;
          break;
        case "initialJumpVelocity":
          this.tRex.setJumpVelocity(value);
          break;
        case "speed":
          this.setSpeed(value);
          break;
      }
    }
    createImageElement(resourceName) {
      const imgSrc = loadTimeData.valueExists(resourceName)
        ? loadTimeData.getString(resourceName)
        : null;
      if (imgSrc) {
        const el = document.createElement("img");
        el.id = resourceName;
        el.src = imgSrc;
        const resourcesElement = document.getElementById("offline-resources");
        assert(resourcesElement);
        resourcesElement.appendChild(el);
        return el;
      }
      return null;
    }
    loadImages() {
      let scale = "1x";
      this.spriteDef = this.getSpriteDefinition().ldpi;
      if (IS_HIDPI) {
        scale = "2x";
        this.spriteDef = this.getSpriteDefinition().hdpi;
      }
      const imageSpriteElement = document.querySelector(`#${RESOURCE_POSTFIX + scale}`);
      assert(imageSpriteElement);
      this.imageSprite = imageSpriteElement;
      if (this.gameType) {
        this.altGameImageSprite = this.createImageElement("altGameSpecificImage" + scale);
        this.altCommonImageSprite = this.createImageElement("altGameCommonImage" + scale);
      }
      this.origImageSprite = this.getRunnerImageSprite();
      if (!this.getRunnerAltGameImageSprite() === null || this.getAltCommonImageSprite() === null) {
        this.altGameAssetsFailedToLoad = true;
        this.altGameModeActive = false;
      }
      if (this.getRunnerImageSprite().complete) {
        this.init();
      } else {
        this.getRunnerImageSprite().addEventListener(RunnerEvents.LOAD, this.init.bind(this));
      }
    }
    loadSounds() {
      if (this.soundsLoaded || IS_IOS) return;
      this.soundsLoaded = true;
      for (const sound in RunnerSounds) {
        const audio = new Audio(pickSoundSource(SOUND_FILES[RunnerSounds[sound]]));
        audio.preload = "auto";
        this.soundFx[sound] = audio;
      }
    }
    setSpeed(newSpeed) {
      const speed = newSpeed || this.currentSpeed;
      if (this.dimensions.width < DEFAULT_DIMENSIONS.width) {
        const mobileSpeed = this.hasSlowdown
          ? speed
          : ((speed * this.dimensions.width) / DEFAULT_DIMENSIONS.width) *
            this.config.mobileSpeedCoefficient;
        this.currentSpeed = mobileSpeed > speed ? speed : mobileSpeed;
      } else if (newSpeed) {
        this.currentSpeed = newSpeed;
      }
    }
    init() {
      assert(this.spriteDef);
      const iconElement = document.querySelector("." + RunnerClasses.ICON);
      if (iconElement) {
        iconElement.style.visibility = "hidden";
      }
      if (this.isArcadeMode()) {
        document.title = document.title + " - " + getA11yString(A11yStrings.ARIA_LABEL);
      }
      this.adjustDimensions();
      this.setSpeed();
      const ariaLabel = getA11yString(A11yStrings.ARIA_LABEL);
      this.containerEl = document.createElement("div");
      this.containerEl.setAttribute("role", IS_MOBILE ? "button" : "application");
      this.containerEl.setAttribute("tabindex", "0");
      this.containerEl.setAttribute("title", getA11yString(A11yStrings.DESCRIPTION));
      this.containerEl.setAttribute("aria-label", ariaLabel);
      this.containerEl.className = RunnerClasses.CONTAINER;
      this.canvas = createCanvas(this.containerEl, this.dimensions.width, this.dimensions.height);
      this.a11yStatusEl = document.createElement("span");
      this.a11yStatusEl.className = "offline-runner-live-region";
      this.a11yStatusEl.setAttribute("aria-live", "assertive");
      // Phase 1.5: the page's own live regions announce events instead.
      this.a11yStatusEl.setAttribute("aria-hidden", "true");
      this.a11yStatusEl.textContent = "";
      this.slowSpeedCheckboxLabel = document.createElement("label");
      this.slowSpeedCheckboxLabel.className = "slow-speed-option hidden";
      this.slowSpeedCheckboxLabel.textContent = getA11yString(A11yStrings.SPEED_LABEL);
      this.slowSpeedCheckbox = document.createElement("input");
      this.slowSpeedCheckbox.setAttribute("type", "checkbox");
      this.slowSpeedCheckbox.setAttribute("title", getA11yString(A11yStrings.SPEED_LABEL));
      this.slowSpeedCheckbox.setAttribute("tabindex", "0");
      this.slowSpeedCheckbox.setAttribute("checked", "checked");
      this.slowSpeedToggleEl = document.createElement("span");
      this.slowSpeedToggleEl.className = "slow-speed-toggle";
      this.slowSpeedCheckboxLabel.appendChild(this.slowSpeedCheckbox);
      this.slowSpeedCheckboxLabel.appendChild(this.slowSpeedToggleEl);
      if (IS_IOS) {
        this.outerContainerEl.appendChild(this.a11yStatusEl);
      } else {
        this.containerEl.appendChild(this.a11yStatusEl);
      }
      const canvasContext = this.canvas.getContext("2d");
      assert(canvasContext);
      this.canvasCtx = canvasContext;
      this.canvasCtx.fillStyle = "#f7f7f7";
      this.canvasCtx.fill();
      updateCanvasScaling(this.canvas);
      this.horizon = new Horizon(
        this.canvas,
        this.spriteDef,
        this.dimensions,
        this.config.gapCoefficient,
        this,
      );
      this.distanceMeter = new DistanceMeter(
        this.canvas,
        this.spriteDef.textSprite,
        this.dimensions.width,
        this,
      );
      this.restoreHighScore();
      this.tRex = new Trex(this.canvas, this.spriteDef.tRex, this);
      this.outerContainerEl.appendChild(this.containerEl);
      this.startListening();
      this.update();
      window.addEventListener(RunnerEvents.RESIZE, this.debounceResize.bind(this));
      this.isDarkMode = false;
    }
    createTouchController() {
      this.touchController = document.createElement("div");
      this.touchController.className = RunnerClasses.TOUCH_CONTROLLER;
      this.touchController.addEventListener(RunnerEvents.TOUCHSTART, this);
      this.touchController.addEventListener(RunnerEvents.TOUCHEND, this);
      this.outerContainerEl.appendChild(this.touchController);
    }
    debounceResize() {
      if (this.resizeTimerId === undefined) {
        this.resizeTimerId = setInterval(this.adjustDimensions.bind(this), 250);
      }
    }
    adjustDimensions() {
      clearInterval(this.resizeTimerId);
      this.resizeTimerId = undefined;
      const boxStyles = window.getComputedStyle(this.outerContainerEl);
      const padding = Number(boxStyles.paddingLeft.substr(0, boxStyles.paddingLeft.length - 2));
      this.dimensions.width = this.outerContainerEl.offsetWidth - padding * 2;
      if (this.isArcadeMode()) {
        this.dimensions.width = Math.min(DEFAULT_DIMENSIONS.width, this.dimensions.width);
        if (this.activated) {
          this.setArcadeModeContainerScale();
        }
      }
      if (this.canvas) {
        assert(this.distanceMeter);
        assert(this.horizon);
        assert(this.tRex);
        assert(this.containerEl);
        this.canvas.width = this.dimensions.width;
        this.canvas.height = this.dimensions.height;
        updateCanvasScaling(this.canvas);
        this.distanceMeter.calcXpos(this.dimensions.width);
        this.clearCanvas();
        this.horizon.update(0, 0, true, false);
        this.tRex.update(0);
        if (this.playing || this.crashed || this.paused) {
          this.containerEl.style.width = this.dimensions.width + "px";
          this.containerEl.style.height = this.dimensions.height + "px";
          this.distanceMeter.update(0, Math.ceil(this.distanceRan));
          this.stop();
        } else {
          this.tRex.draw(0, 0);
        }
        if (this.crashed && this.gameOverPanel) {
          this.gameOverPanel.updateDimensions(this.dimensions.width);
          this.gameOverPanel.draw(this.altGameModeActive, this.tRex);
        }
      }
    }
    playIntro() {
      if (!this.activated && !this.crashed) {
        assert(this.tRex);
        assert(this.containerEl);
        this.playingIntro = true;
        this.tRex.playingIntro = true;
        const reducedMotion = !!(
          dino15Hook() &&
          typeof dino15Hook().reducedMotion === "function" &&
          dino15Hook().reducedMotion()
        );
        if (!reducedMotion) {
          const keyframes =
            "@-webkit-keyframes intro { " +
            "from { width:" +
            this.tRex.config.width +
            "px }" +
            "to { width: " +
            this.dimensions.width +
            "px }" +
            "}";
          let introStyleElement = document.getElementById("runner-intro-keyframes");
          if (!introStyleElement) {
            introStyleElement = document.createElement("style");
            introStyleElement.id = "runner-intro-keyframes";
            document.head.appendChild(introStyleElement);
          }
          introStyleElement.textContent = keyframes;
          this.containerEl.addEventListener(RunnerEvents.ANIM_END, this.startGame.bind(this));
          this.containerEl.style.webkitAnimation = "intro .4s ease-out 1 both";
        }
        this.containerEl.style.width = this.dimensions.width + "px";
        this.setPlayStatus(true);
        this.activated = true;
        // Phase 1.5: with reduced motion the intro width animation is skipped
        // entirely (no animationend event would fire), so start immediately.
        if (reducedMotion) {
          this.tRex.xPos = this.tRex.xInitialPos = this.tRex.config.startXPos;
          this.startGame();
        }
      } else if (this.crashed) {
        this.restart();
      }
    }
    startGame() {
      assert(this.containerEl);
      assert(this.tRex);
      if (this.isArcadeMode()) {
        this.setArcadeMode();
      }
      this.toggleSpeed();
      this.runningTime = 0;
      this.playingIntro = false;
      this.tRex.playingIntro = false;
      this.containerEl.style.webkitAnimation = "";
      this.playCount++;
      notifyGame("start", { speedMode: this.speedMode, practice: !!this.practiceMode });
      if (this.hasAudioCuesInternal) {
        this.getGeneratedSoundFx().background();
        this.containerEl.setAttribute("title", getA11yString(A11yStrings.JUMP));
      }
      document.addEventListener(RunnerEvents.VISIBILITY, this.onVisibilityChange.bind(this));
      window.addEventListener(RunnerEvents.BLUR, this.onVisibilityChange.bind(this));
      window.addEventListener(RunnerEvents.FOCUS, this.onVisibilityChange.bind(this));
    }
    clearCanvas() {
      assert(this.canvasCtx);
      this.canvasCtx.clearRect(0, 0, this.dimensions.width, this.dimensions.height);
    }
    isCanvasInView() {
      assert(this.containerEl);
      return this.containerEl.getBoundingClientRect().top > this.config.canvasInViewOffset;
    }
    enableAltGameMode() {
      this.imageSprite = this.getRunnerAltGameImageSprite();
      assert(this.gameType);
      assert(this.tRex);
      assert(this.horizon);
      this.spriteDefinition = spriteDefinitionByType[this.gameType];
      if (IS_HIDPI) {
        this.spriteDef = this.getSpriteDefinition().hdpi;
      } else {
        this.spriteDef = this.getSpriteDefinition().ldpi;
      }
      this.altGameModeActive = true;
      this.tRex.enableAltGameMode(this.spriteDef.tRex);
      this.horizon.enableAltGameMode(this.spriteDef);
      if (this.hasAudioCuesInternal) {
        this.getGeneratedSoundFx()?.background();
      }
    }
    update() {
      assert(this.tRex);
      this.updatePending = false;
      const now = getTimeStamp();
      let deltaTime = now - (this.time || now);
      if (this.altGameModeFlashTimer !== null) {
        if (this.altGameModeFlashTimer <= 0) {
          this.altGameModeFlashTimer = null;
          this.tRex.setFlashing(false);
          this.enableAltGameMode();
        } else if (this.altGameModeFlashTimer > 0) {
          this.altGameModeFlashTimer -= deltaTime;
          this.tRex.update(deltaTime);
          deltaTime = 0;
        }
      }
      this.time = now;
      if (this.playing) {
        assert(this.distanceMeter);
        assert(this.horizon);
        assert(this.canvasCtx);
        this.clearCanvas();
        if (this.altGameModeActive && this.fadeInTimer <= this.config.fadeDuration) {
          this.fadeInTimer += deltaTime / 1e3;
          this.canvasCtx.globalAlpha = this.fadeInTimer;
        } else {
          this.canvasCtx.globalAlpha = 1;
        }
        if (this.tRex.jumping) {
          this.tRex.updateJump(deltaTime);
        }
        this.runningTime += deltaTime;
        const hasObstacles = this.runningTime > this.config.clearTime;
        if (this.tRex.jumpCount === 1 && !this.playingIntro) {
          this.playIntro();
        }
        if (this.playingIntro) {
          this.horizon.update(0, this.currentSpeed, hasObstacles, false);
        } else if (!this.crashed) {
          const showNightMode = this.isDarkMode !== this.inverted;
          deltaTime = !this.activated ? 0 : deltaTime;
          this.horizon.update(deltaTime, this.currentSpeed, hasObstacles, showNightMode);
        }
        const firstObstacle = this.horizon.obstacles[0];
        if (hasObstacles && firstObstacle && firstObstacle.xPos < this.dimensions.width) {
          const hook = dino15Hook();
          if (hook && typeof hook.onObstacle === "function") {
            try {
              hook.onObstacle(this, firstObstacle);
            } catch (error) {
              // Accessibility hooks must never break the game.
            }
          }
        }
        let collision =
          hasObstacles && firstObstacle && this.checkForCollision(firstObstacle, this.tRex);
        if (collision) {
          // Phase 1.5 practice mode: obstacles never end the run.
          const hook = dino15Hook();
          if (hook && typeof hook.ignoreCollision === "function") {
            try {
              if (hook.ignoreCollision(this, firstObstacle)) collision = false;
            } catch (error) {
              // Accessibility hooks must never break the game.
            }
          }
        }
        if (this.hasAudioCuesInternal && hasObstacles) {
          assert(firstObstacle);
          const jumpObstacle = firstObstacle.typeConfig.type !== "collectable";
          if (!firstObstacle.jumpAlerted) {
            const threshold = this.config.audiocueProximityThreshold;
            const adjProximityThreshold =
              threshold + threshold * Math.log10(this.currentSpeed / this.config.speed);
            if (firstObstacle.xPos < adjProximityThreshold) {
              if (jumpObstacle) {
                this.getGeneratedSoundFx().jump();
              }
              firstObstacle.jumpAlerted = true;
            }
          }
        }
        if (
          this.isAltGameModeEnabled() &&
          collision &&
          firstObstacle &&
          firstObstacle.typeConfig.type === "collectable"
        ) {
          this.horizon.removeFirstObstacle();
          this.tRex.setFlashing(true);
          collision = false;
          this.altGameModeFlashTimer = this.config.flashDuration;
          this.runningTime = 0;
          if (this.hasAudioCuesInternal) {
            this.getGeneratedSoundFx().collect();
          }
        }
        if (!collision) {
          this.distanceRan += (this.currentSpeed * deltaTime) / this.msPerFrame;
          if (this.currentSpeed < this.config.maxSpeed) {
            this.currentSpeed += this.config.acceleration;
          }
        } else {
          this.gameOver();
        }
        const playAchievementSound = this.distanceMeter.update(
          deltaTime,
          Math.ceil(this.distanceRan),
        );
        if (!this.hasAudioCuesInternal && playAchievementSound) {
          this.playSound(this.soundFx.SCORE);
          notifyGame("milestone", {
            score: this.distanceMeter.getActualDistance(Math.ceil(this.distanceRan)),
          });
        }
        if (!this.isAltGameModeEnabled()) {
          if (this.invertTimer > this.config.invertFadeDuration) {
            this.invertTimer = 0;
            this.invertTrigger = false;
            this.invert(false);
          } else if (this.invertTimer) {
            this.invertTimer += deltaTime;
          } else {
            const actualDistance = this.distanceMeter.getActualDistance(
              Math.ceil(this.distanceRan),
            );
            if (actualDistance > 0) {
              this.invertTrigger = !(actualDistance % this.config.invertDistance);
              if (this.invertTrigger && this.invertTimer === 0) {
                this.invertTimer += deltaTime;
                this.invert(false);
              }
            }
          }
        }
      }
      if (this.playing || (!this.activated && this.tRex.blinkCount < this.config.maxBlinkCount)) {
        this.tRex.update(deltaTime);
        this.scheduleNextUpdate();
      }
    }
    handleEvent(e) {
      switch (e.type) {
        case RunnerEvents.KEYDOWN:
        case RunnerEvents.TOUCHSTART:
        case RunnerEvents.POINTERDOWN:
          this.onKeyDown(e);
          break;
        case RunnerEvents.KEYUP:
        case RunnerEvents.TOUCHEND:
        case RunnerEvents.POINTERUP:
          this.onKeyUp(e);
          break;
        case RunnerEvents.GAMEPADCONNECTED:
          this.onGamepadConnected();
          break;
      }
    }
    handleCanvasKeyPress(e) {
      if (e instanceof KeyboardEvent && runnerKeycodes.jump.includes(e.keyCode)) {
        this.onKeyDown(e);
      }
    }
    preventScrolling(e) {
      if (e.keyCode === 32) {
        e.preventDefault();
      }
    }
    toggleSpeed() {
      if (this.hasAudioCuesInternal) {
        assert(this.slowSpeedCheckbox);
        const speedChange = this.hasSlowdown !== this.slowSpeedCheckbox.checked;
        if (speedChange) {
          assert(this.horizon);
          assert(this.tRex);
          this.hasSlowdownInternal = this.slowSpeedCheckbox.checked;
          const updatedConfig = this.hasSlowdown ? slowModeConfig : normalModeConfig;
          this.config = Object.assign(defaultBaseConfig, updatedConfig);
          this.currentSpeed = updatedConfig.speed;
          this.tRex.enableSlowConfig();
          this.horizon.adjustObstacleSpeed();
        }
        if (this.playing) {
          this.disableSpeedToggle(true);
        }
      }
    }
    showSpeedToggle(e) {}
    disableSpeedToggle(disable) {}
    startListening() {
      assert(this.containerEl);
      assert(this.canvas);
      this.containerEl.addEventListener(RunnerEvents.KEYDOWN, this.handleCanvasKeyPress.bind(this));
      if (!IS_MOBILE) {
        this.containerEl.addEventListener(RunnerEvents.FOCUS, this.showSpeedToggle.bind(this));
      }
      this.canvas.addEventListener(RunnerEvents.KEYDOWN, this.preventScrolling.bind(this));
      this.canvas.addEventListener(RunnerEvents.KEYUP, this.preventScrolling.bind(this));
      document.addEventListener(RunnerEvents.KEYDOWN, this);
      document.addEventListener(RunnerEvents.KEYUP, this);
      this.containerEl.addEventListener(RunnerEvents.TOUCHSTART, this);
      document.addEventListener(RunnerEvents.POINTERDOWN, this);
      document.addEventListener(RunnerEvents.POINTERUP, this);
      if (this.isArcadeMode()) {
        window.addEventListener(RunnerEvents.GAMEPADCONNECTED, this);
      }
    }
    onKeyDown(e) {
      if (e instanceof KeyboardEvent) {
        if (shouldIgnoreGameKey(e)) {
          this.ignoredKeys.add(e.keyCode);
          return;
        }
        this.ignoredKeys.delete(e.keyCode);
      } else if (
        e.target &&
        e.target.closest &&
        e.target.closest("button, a, input, select, textarea, label, dialog")
      ) {
        // Phase 1.5: pointer presses on page controls are never game input
        // (and must not be preventDefault()ed, or mobile taps on Pause /
        // Settings could stop producing click events).
        return;
      }
      if (IS_MOBILE && this.playing) {
        e.preventDefault();
      }
      if (this.isCanvasInView()) {
        if (
          e instanceof KeyboardEvent &&
          runnerKeycodes.jump.includes(e.keyCode) &&
          e.target === this.slowSpeedCheckbox
        ) {
          return;
        }
        if (!this.crashed && !this.paused) {
          const isMobileMousePointerDown =
            IS_MOBILE &&
            e instanceof PointerEvent &&
            e.type === RunnerEvents.POINTERDOWN &&
            e.pointerType === "mouse";
          const isMobileMouseInput =
            isMobileMousePointerDown &&
            (e.target === this.containerEl ||
              (IS_IOS && (e.target === this.touchController || e.target === this.canvas)));
          const isMobileMouseClick =
            isMobileMousePointerDown &&
            !isMobileMouseInput &&
            e.button === 0 &&
            (e.target === this.canvas || e.target === this.touchController);
          assert(this.tRex);
          if (
            (e instanceof KeyboardEvent && runnerKeycodes.jump.includes(e.keyCode)) ||
            e.type === RunnerEvents.TOUCHSTART ||
            isMobileMouseInput ||
            isMobileMouseClick
          ) {
            e.preventDefault();
            if (!this.playing) {
              if (!this.touchController && e.type === RunnerEvents.TOUCHSTART) {
                this.createTouchController();
              }
              if (isMobileMouseInput) {
                this.handleCanvasKeyPress(e);
              }
              this.loadSounds();
              this.setPlayStatus(true);
              this.update();
              if (window.errorPageController) {
                window.errorPageController.trackEasterEgg();
              }
            }
            // Phase 1.5: jumping while ducking stands up first (with toggle duck
            // this lets a player leave the duck pose with the jump key).
            if (this.tRex.ducking) {
              this.tRex.setDuck(false);
            }
            if (!this.tRex.jumping && !this.tRex.ducking) {
              if (this.hasAudioCuesInternal) {
                this.getGeneratedSoundFx().cancelFootSteps();
              } else {
                this.playSound(this.soundFx.BUTTON_PRESS);
              }
              this.tRex.startJump(this.currentSpeed);
            }
          } else if (
            this.playing &&
            e instanceof KeyboardEvent &&
            runnerKeycodes.duck.includes(e.keyCode)
          ) {
            e.preventDefault();
            if (e.repeat) return;
            if (isToggleDuck()) {
              // Phase 1.5 "toggle duck": press once to duck, again to stand.
              if (this.tRex.ducking) {
                this.tRex.setDuck(false);
              } else if (this.tRex.jumping) {
                this.tRex.setSpeedDrop();
              } else {
                this.tRex.setDuck(true);
              }
            } else if (this.tRex.jumping) {
              this.tRex.setSpeedDrop();
            } else if (!this.tRex.jumping && !this.tRex.ducking) {
              this.tRex.setDuck(true);
            }
          }
        }
      }
    }
    onKeyUp(e) {
      assert(this.tRex);
      const keyCode = "keyCode" in e ? e.keyCode : 0;
      if (e instanceof KeyboardEvent && this.ignoredKeys.has(keyCode)) {
        this.ignoredKeys.delete(keyCode);
        return;
      }
      if (e instanceof KeyboardEvent && shouldIgnoreGameKey(e)) {
        // Phase 1.5: key releases while the settings dialog / remap capture /
        // a form control has focus must never end a jump or resume a paused run.
        return;
      }
      // Phase 1.5: only pointer releases on the game surface count as jump
      // releases. Clicking a button or the settings dialog must never end a jump
      // or resume a paused run behind the UI's back.
      const isPointerEndOnCanvas =
        e.type === RunnerEvents.POINTERUP &&
        (e.target === this.canvas || e.target === this.touchController);
      const isjumpKey =
        runnerKeycodes.jump.includes(keyCode) ||
        e.type === RunnerEvents.TOUCHEND ||
        isPointerEndOnCanvas;
      if (this.isRunning() && isjumpKey) {
        this.tRex.endJump();
      } else if (runnerKeycodes.duck.includes(keyCode)) {
        this.tRex.speedDrop = false;
        // In toggle-duck mode releasing the key must not stand the dino up.
        if (!isToggleDuck()) {
          this.tRex.setDuck(false);
        }
      } else if (this.crashed) {
        const deltaTime = getTimeStamp() - this.time;
        if (
          this.isCanvasInView() &&
          (runnerKeycodes.restart.includes(keyCode) ||
            this.isLeftClickOnCanvas(e) ||
            (deltaTime >= this.config.gameoverClearTime && runnerKeycodes.jump.includes(keyCode)))
        ) {
          this.handleGameOverClicks(e);
        }
      } else if (this.paused && isjumpKey) {
        // Phase 1.5: go through resumeGame() so pause bookkeeping and the
        // "resume" event stay in sync (the page UI and live region rely on it).
        this.resumeGame();
      }
    }
    onGamepadConnected() {
      if (!this.pollingGamepads) {
        this.pollGamepadState();
      }
    }
    pollGamepadState() {
      const gamepads = navigator.getGamepads();
      this.pollActiveGamepad(gamepads);
      this.pollingGamepads = true;
      requestAnimationFrame(this.pollGamepadState.bind(this));
    }
    pollForActiveGamepad(gamepads) {
      for (const [i, gamepad] of gamepads.entries()) {
        if (gamepad && gamepad.buttons.length > 0 && gamepad.buttons[0].pressed) {
          this.gamepadIndex = i;
          this.pollActiveGamepad(gamepads);
          return;
        }
      }
    }
    pollActiveGamepad(gamepads) {
      if (this.gamepadIndex === undefined) {
        this.pollForActiveGamepad(gamepads);
        return;
      }
      const gamepad = gamepads[this.gamepadIndex];
      if (!gamepad) {
        this.gamepadIndex = undefined;
        this.pollForActiveGamepad(gamepads);
        return;
      }
      this.pollGamepadButton(gamepad, 0, 38);
      if (gamepad.buttons.length >= 2) {
        this.pollGamepadButton(gamepad, 1, 40);
      }
      if (gamepad.buttons.length >= 10) {
        this.pollGamepadButton(gamepad, 9, 13);
      }
      this.previousGamepad = gamepad;
    }
    pollGamepadButton(gamepad, buttonIndex, keyCode) {
      const state = gamepad.buttons[buttonIndex]?.pressed || false;
      let previousState = false;
      if (this.previousGamepad) {
        previousState = this.previousGamepad.buttons[buttonIndex]?.pressed || false;
      }
      if (state !== previousState) {
        const e = new KeyboardEvent(state ? RunnerEvents.KEYDOWN : RunnerEvents.KEYUP, {
          keyCode: keyCode,
        });
        document.dispatchEvent(e);
      }
    }
    handleGameOverClicks(e) {
      if (e.target !== this.slowSpeedCheckbox) {
        assert(this.distanceMeter);
        e.preventDefault();
        if (this.distanceMeter.hasClickedOnHighScore(e) && this.highestScore) {
          if (this.distanceMeter.isHighScoreFlashing()) {
            this.saveHighScore(0, true);
            this.distanceMeter.resetHighScore();
          } else {
            this.distanceMeter.startHighScoreFlashing();
          }
        } else {
          this.distanceMeter.cancelHighScoreFlashing();
          this.restart();
        }
      }
    }
    isLeftClickOnCanvas(e) {
      if (!(e instanceof MouseEvent)) {
        return false;
      }
      return (
        e.button != null &&
        e.button < 2 &&
        e.type === RunnerEvents.POINTERUP &&
        (e.target === this.canvas ||
          (IS_MOBILE && this.hasAudioCuesInternal && e.target === this.containerEl))
      );
    }
    scheduleNextUpdate() {
      if (!this.updatePending) {
        this.updatePending = true;
        this.raqId = requestAnimationFrame(this.update.bind(this));
      }
    }
    isRunning() {
      return !!this.raqId;
    }
    initializeHighScore(highScore) {
      assert(this.distanceMeter);
      this.syncHighestScore = true;
      highScore = Math.ceil(highScore);
      if (highScore < this.highestScore) {
        if (window.errorPageController) {
          window.errorPageController.updateEasterEggHighScore(this.highestScore);
        }
        return;
      }
      this.highestScore = highScore;
      this.distanceMeter.setHighScore(this.highestScore);
    }
    restoreHighScore() {
      let stored = 0;
      try {
        stored = Number(window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY)) || 0;
      } catch (error) {
        // Storage can be unavailable (private mode, file:// quirks, ...): play on.
      }
      this.syncHighestScore = true;
      if (stored > 0) this.initializeHighScore(stored);
    }
    saveHighScore(distanceRan, resetScore) {
      assert(this.distanceMeter);
      this.highestScore = resetScore ? 0 : Math.ceil(distanceRan);
      this.distanceMeter.setHighScore(this.highestScore);
      if (this.syncHighestScore) {
        try {
          window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(this.highestScore));
        } catch (error) {
          // Ignore storage failures, the in-memory high score still works.
        }
      }
    }
    gameOver() {
      assert(this.distanceMeter);
      assert(this.tRex);
      assert(this.containerEl);
      this.playSound(this.soundFx.HIT);
      vibrate(200);
      this.stop();
      this.crashed = true;
      this.distanceMeter.achievement = false;
      this.tRex.update(100, Status.CRASHED);
      if (!this.gameOverPanel) {
        const origSpriteDef = IS_HIDPI
          ? spriteDefinitionByType.original.hdpi
          : spriteDefinitionByType.original.ldpi;
        if (this.canvas) {
          if (this.isAltGameModeEnabled()) {
            this.gameOverPanel = new GameOverPanel(
              this.canvas,
              origSpriteDef.textSprite,
              origSpriteDef.restart,
              this.dimensions,
              this,
              origSpriteDef.altGameEnd,
              this.altGameModeActive,
            );
          } else {
            this.gameOverPanel = new GameOverPanel(
              this.canvas,
              origSpriteDef.textSprite,
              origSpriteDef.restart,
              this.dimensions,
              this,
            );
          }
        }
      }
      assert(this.gameOverPanel);
      this.gameOverPanel.draw(this.altGameModeActive, this.tRex);
      this.lastRunNewRecord = this.distanceRan > this.highestScore;
      if (this.lastRunNewRecord) {
        this.saveHighScore(this.distanceRan);
      }
      this.time = getTimeStamp();
      if (this.hasAudioCuesInternal) {
        this.getGeneratedSoundFx().stopAll();
        assert(this.containerEl);
        this.announcePhrase(
          getA11yString(A11yStrings.GAME_OVER).replace(
            "$1",
            this.distanceMeter.getActualDistance(this.distanceRan).toString(),
          ) +
            " " +
            getA11yString(A11yStrings.HIGH_SCORE).replace(
              "$1",
              this.distanceMeter.getActualDistance(this.highestScore).toString(),
            ),
        );
        this.containerEl.setAttribute("title", getA11yString(A11yStrings.ARIA_LABEL));
      }
      this.showSpeedToggle();
      this.disableSpeedToggle(false);
      // Phase 1.5 event for the live region / status bar.
      this.manualPause = false;
      this.autoPaused = false;
      const finalScore = this.distanceMeter.getActualDistance(Math.ceil(this.distanceRan));
      const bestScore = this.distanceMeter.getActualDistance(this.highestScore);
      notifyGame("crash", {
        score: finalScore,
        best: bestScore,
        newRecord: !!this.lastRunNewRecord,
        distancePx: this.distanceRan,
      });
    }
    stop() {
      this.setPlayStatus(false);
      this.paused = true;
      cancelAnimationFrame(this.raqId);
      this.raqId = 0;
      if (this.hasAudioCuesInternal) {
        this.getGeneratedSoundFx().stopAll();
      }
    }
    play() {
      if (!this.crashed) {
        assert(this.tRex);
        this.setPlayStatus(true);
        this.paused = false;
        this.tRex.update(0, Status.RUNNING);
        this.time = getTimeStamp();
        this.update();
        if (this.hasAudioCuesInternal) {
          this.getGeneratedSoundFx().background();
        }
      }
    }
    restart() {
      if (!this.raqId) {
        assert(this.containerEl);
        assert(this.gameOverPanel);
        assert(this.tRex);
        assert(this.horizon);
        assert(this.distanceMeter);
        this.playCount++;
        this.runningTime = 0;
        this.setPlayStatus(true);
        this.toggleSpeed();
        this.manualPause = false;
        this.autoPaused = false;
        this.ignoredKeys.clear();
        this.lastRunNewRecord = false;
        this.paused = false;
        this.crashed = false;
        this.distanceRan = 0;
        this.setSpeed(this.config.speed);
        this.time = getTimeStamp();
        this.containerEl.classList.remove(RunnerClasses.CRASHED);
        this.clearCanvas();
        this.distanceMeter.reset();
        this.horizon.reset();
        this.tRex.reset();
        this.playSound(this.soundFx.BUTTON_PRESS);
        this.invert(true);
        this.update();
        this.gameOverPanel.reset();
        if (this.hasAudioCuesInternal) {
          this.getGeneratedSoundFx().background();
        }
        this.containerEl.setAttribute("title", getA11yString(A11yStrings.JUMP));
        this.announcePhrase(getA11yString(A11yStrings.STARTED));
        notifyGame("restart", {});
      }
    }

    /* ------------------------------------------------------------------ */
    /* Phase 1.5 accessibility API (used by js/app.js)                    */
    /* ------------------------------------------------------------------ */

    /** Pause a live run. Returns true when the game was running. */
    pauseGame() {
      if (!this.playing || this.crashed || this.paused) return false;
      this.manualPause = true;
      this.autoPaused = false;
      this.stop();
      notifyGame("pause", {});
      return true;
    }

    /** Resume a paused run (manual or automatic). */
    resumeGame() {
      if (!this.paused || this.crashed) return false;
      this.manualPause = false;
      this.autoPaused = false;
      assert(this.tRex);
      this.tRex.reset();
      this.play();
      notifyGame("resume", {});
      return true;
    }

    /** Pause toggle for the P key, the Pause button and the settings dialog. */
    togglePause() {
      if (this.crashed) return false;
      if (this.paused) {
        if (!this.activated && !this.playing) return false;
        return this.resumeGame();
      }
      return this.pauseGame();
    }

    /** Jump / start / restart trigger for the on-screen Jump button and tests. */
    pressJump() {
      if (this.crashed) {
        this.restart();
        return;
      }
      if (this.paused) {
        if (this.activated) this.resumeGame();
        return;
      }
      assert(this.tRex);
      if (!this.playing) {
        this.loadSounds();
        this.setPlayStatus(true);
        this.update();
      }
      if (this.tRex.ducking) this.tRex.setDuck(false);
      if (!this.tRex.jumping && !this.tRex.ducking) {
        this.playSound(this.soundFx.BUTTON_PRESS);
        this.tRex.startJump(this.currentSpeed);
      }
    }

    /** Hold (true) / release (false) duck from a pointer button. */
    setDuckHeld(held) {
      assert(this.tRex);
      if (held) {
        if (!this.playing || this.crashed || this.paused) return;
        if (this.tRex.jumping) {
          this.tRex.setSpeedDrop();
        } else if (!this.tRex.ducking) {
          this.tRex.setDuck(true);
        }
      } else {
        this.tRex.speedDrop = false;
        this.tRex.setDuck(false);
      }
    }

    /** Restart button: runs again after a crash, or restarts a live run. */
    restartRun() {
      if (this.crashed) {
        this.restart();
        return true;
      }
      if (!this.activated) return false;
      this.resetRun();
      return true;
    }

    /** Restart a live or paused run without showing the game over panel. */
    resetRun() {
      assert(this.tRex);
      assert(this.horizon);
      assert(this.distanceMeter);
      this.manualPause = false;
      this.autoPaused = false;
      this.ignoredKeys.clear();
      this.runningTime = 0;
      this.setPlayStatus(true);
      this.paused = false;
      this.crashed = false;
      this.distanceRan = 0;
      this.setSpeed(this.config.speed);
      this.time = getTimeStamp();
      if (this.containerEl) this.containerEl.classList.remove(RunnerClasses.CRASHED);
      this.clearCanvas();
      this.distanceMeter.reset();
      this.horizon.reset();
      this.tRex.reset();
      this.invert(true);
      if (this.gameOverPanel) this.gameOverPanel.reset();
      this.playSound(this.soundFx.BUTTON_PRESS);
      this.update();
      notifyGame("restart", {});
    }

    /** Speed mode: "normal" (original), "slow" (Chrome's slow mode) or "gentle". */
    setSpeedMode(mode) {
      const modes = { normal: normalModeConfig, slow: slowModeConfig, gentle: gentleModeConfig };
      const nextMode = mode in modes ? mode : "normal";
      const base = modes[nextMode];
      this.speedMode = nextMode;
      this.hasSlowdownInternal = nextMode !== "normal";
      this.config = Object.assign({}, defaultBaseConfig, base);
      if (this.tRex) {
        assert(this.horizon);
        this.horizon.gapCoefficient = base.gapCoefficient;
        this.horizon.adjustObstacleSpeed();
        this.tRex.enableSlowConfig();
      }
      this.currentSpeed = base.speed;
      this.setSpeed(base.speed);
      if (this.currentSpeed > base.maxSpeed) this.currentSpeed = base.maxSpeed;
    }

    setPlayStatus(isPlaying) {
      if (this.touchController) {
        this.touchController.classList.toggle(HIDDEN_CLASS, !isPlaying);
      }
      this.playing = isPlaying;
    }
    isArcadeMode() {
      return document.title.startsWith(ARCADE_MODE_URL, IS_RTL ? 1 : 0);
    }
    setArcadeMode() {
      document.body.classList.add(RunnerClasses.ARCADE_MODE);
      this.setArcadeModeContainerScale();
    }
    setArcadeModeContainerScale() {
      assert(this.containerEl);
      const windowHeight = window.innerHeight;
      const scaleHeight = windowHeight / this.dimensions.height;
      const scaleWidth = window.innerWidth / this.dimensions.width;
      const scale = Math.max(1, Math.min(scaleHeight, scaleWidth));
      const scaledCanvasHeight = this.dimensions.height * scale;
      const translateY =
        Math.ceil(
          Math.max(
            0,
            (windowHeight - scaledCanvasHeight - this.config.arcadeModeInitialTopPosition) *
              this.config.arcadeModeTopPositionPercent,
          ),
        ) * window.devicePixelRatio;
      const cssScale = IS_RTL ? -scale + "," + scale : scale;
      this.containerEl.style.transform = "scale(" + cssScale + ") translateY(" + translateY + "px)";
    }
    onVisibilityChange(e) {
      if (document.hidden || e.type === "blur" || document.visibilityState !== "visible") {
        // Phase 1.5: remember that we paused automatically (and never override a manual pause).
        if (this.playing && !this.manualPause) {
          this.autoPaused = true;
          this.stop();
          notifyGame("autoPause", {});
        }
      } else if (!this.crashed && this.autoPaused && !this.manualPause) {
        // Phase 1.5: only resume by itself when the player asked for that.
        // By default the game stays paused after focus returns and waits for
        // a deliberate resume, so nothing crashes while the player is away.
        const hook = dino15Hook();
        const autoResume =
          !hook || typeof hook.autoResumeOnFocus !== "function" || hook.autoResumeOnFocus();
        if (autoResume) {
          assert(this.tRex);
          this.autoPaused = false;
          this.tRex.reset();
          this.play();
          notifyGame("autoResume", {});
        } else {
          notifyGame("focusPaused", {});
        }
      }
    }
    playSound(sound) {
      if (!sound) return;
      // Phase 1.5: honour the sound toggle and volume slider from the settings.
      const hook = dino15Hook();
      if (hook && typeof hook.playSound === "function") {
        let handled = false;
        try {
          handled = hook.playSound(sound) === true;
        } catch (error) {
          handled = false;
        }
        if (handled) return;
      }
      try {
        const node = sound.cloneNode();
        node.volume = 0.7;
        const played = node.play();
        if (played && typeof played.catch === "function") played.catch(() => {});
      } catch (error) {
        // Audio is best effort: a blocked or missing sound must never break the game.
      }
    }
    invert(reset) {
      const htmlEl = document.firstElementChild;
      assert(htmlEl);
      if (reset) {
        const wasInverted = this.inverted;
        htmlEl.classList.toggle(RunnerClasses.INVERTED, false);
        this.invertTimer = 0;
        this.inverted = false;
        if (wasInverted) notifyGame("day", {});
      } else {
        const wasInverted = this.inverted;
        this.inverted = htmlEl.classList.toggle(RunnerClasses.INVERTED, this.invertTrigger);
        if (this.inverted !== wasInverted) {
          notifyGame(this.inverted ? "night" : "day", {});
        }
      }
    }
    announcePhrase(phrase) {
      if (this.a11yStatusEl) {
        this.a11yStatusEl.textContent = "";
        this.a11yStatusEl.textContent = phrase;
      }
    }
    checkForCollision(obstacle, tRex, canvasCtx) {
      const tRexBox = new CollisionBox(
        tRex.xPos + 1,
        tRex.yPos + 1,
        tRex.config.width - 2,
        tRex.config.height - 2,
      );
      const obstacleBox = new CollisionBox(
        obstacle.xPos + 1,
        obstacle.yPos + 1,
        obstacle.typeConfig.width * obstacle.size - 2,
        obstacle.typeConfig.height - 2,
      );
      if (canvasCtx) {
        drawCollisionBoxes(canvasCtx, tRexBox, obstacleBox);
      }
      if (boxCompare(tRexBox, obstacleBox)) {
        const collisionBoxes = obstacle.collisionBoxes;
        let tRexCollisionBoxes = [];
        if (this.isAltGameModeEnabled()) {
          const runnerSpriteDefinition = this.getSpriteDefinition();
          assert(runnerSpriteDefinition);
          assert(runnerSpriteDefinition.tRex);
          tRexCollisionBoxes = runnerSpriteDefinition.tRex.collisionBoxes;
        } else {
          tRexCollisionBoxes = tRex.getCollisionBoxes();
        }
        for (const tRexCollisionBox of tRexCollisionBoxes) {
          for (const obstacleCollixionBox of collisionBoxes) {
            const adjTrexBox = createAdjustedCollisionBox(tRexCollisionBox, tRexBox);
            const adjObstacleBox = createAdjustedCollisionBox(obstacleCollixionBox, obstacleBox);
            const crashed = boxCompare(adjTrexBox, adjObstacleBox);
            if (canvasCtx) {
              drawCollisionBoxes(canvasCtx, adjTrexBox, adjObstacleBox);
            }
            if (crashed) {
              return [adjTrexBox, adjObstacleBox];
            }
          }
        }
      }
      return null;
    }
  }
  function updateCanvasScaling(canvas, width, height) {
    const context = canvas.getContext("2d");
    assert(context);
    const devicePixelRatio = Math.floor(window.devicePixelRatio) || 1;
    const backingStoreRatio =
      "webkitBackingStorePixelRatio" in context
        ? Math.floor(context.webkitBackingStorePixelRatio)
        : 1;
    const ratio = devicePixelRatio / backingStoreRatio;
    if (devicePixelRatio !== backingStoreRatio) {
      const oldWidth = canvas.width;
      const oldHeight = canvas.height;
      canvas.width = oldWidth * ratio;
      canvas.height = oldHeight * ratio;
      canvas.style.width = oldWidth + "px";
      canvas.style.height = oldHeight + "px";
      context.scale(ratio, ratio);
      return true;
    } else if (devicePixelRatio === 1) {
      canvas.style.width = canvas.width + "px";
      canvas.style.height = canvas.height + "px";
    }
    return false;
  }
  function getA11yString(stringName) {
    return loadTimeData.valueExists(stringName) ? loadTimeData.getString(stringName) : "";
  }
  function vibrate(duration) {
    if (IS_MOBILE && window.navigator.vibrate) {
      window.navigator.vibrate(duration);
    }
  }
  function createCanvas(container, width, height, classname) {
    const canvas = document.createElement("canvas");
    canvas.className = RunnerClasses.CANVAS;
    canvas.width = width;
    canvas.height = height;
    container.appendChild(canvas);
    return canvas;
  }
  /* decodeBase64ToArrayBuffer() removed: sounds are loaded from assets/sounds/*.{ogg,mp3,m4a} */ function createAdjustedCollisionBox(
    box,
    adjustment,
  ) {
    return new CollisionBox(box.x + adjustment.x, box.y + adjustment.y, box.width, box.height);
  }
  function drawCollisionBoxes(canvasCtx, tRexBox, obstacleBox) {
    canvasCtx.save();
    canvasCtx.strokeStyle = "#f00";
    canvasCtx.strokeRect(tRexBox.x, tRexBox.y, tRexBox.width, tRexBox.height);
    canvasCtx.strokeStyle = "#0f0";
    canvasCtx.strokeRect(obstacleBox.x, obstacleBox.y, obstacleBox.width, obstacleBox.height);
    canvasCtx.restore();
  }
  function boxCompare(tRexBox, obstacleBox) {
    const tRexBoxX = tRexBox.x;
    const tRexBoxY = tRexBox.y;
    const obstacleBoxX = obstacleBox.x;
    const obstacleBoxY = obstacleBox.y;
    if (
      tRexBoxX < obstacleBoxX + obstacleBox.width &&
      tRexBoxX + tRexBox.width > obstacleBoxX &&
      tRexBoxY < obstacleBoxY + obstacleBox.height &&
      tRexBox.height + tRexBoxY > obstacleBoxY
    ) {
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Phase 1.5 accessibility hooks (installed by js/app.js)             */
  /* ------------------------------------------------------------------ */

  function dino15Hook() {
    return window.__dino15 || null;
  }

  function notifyGame(type, detail) {
    const hook = dino15Hook();
    if (hook && typeof hook.onGameEvent === "function") {
      try {
        hook.onGameEvent(type, detail || {});
      } catch (error) {
        // Accessibility hooks must never break the game.
      }
    }
  }

  function shouldIgnoreGameKey(event) {
    const hook = dino15Hook();
    if (hook && typeof hook.shouldIgnoreKey === "function") {
      try {
        if (hook.shouldIgnoreKey(event)) return true;
      } catch (error) {
        // Fall through to the built-in guard.
      }
    }
    const target = event && event.target;
    if (target && target !== document && target !== window) {
      const tagName = target.tagName;
      if (
        tagName === "INPUT" ||
        tagName === "SELECT" ||
        tagName === "TEXTAREA" ||
        tagName === "A" ||
        target.isContentEditable
      ) {
        return true;
      }
      // A focused button keeps its native Space / Enter activation; other game
      // keys (arrows, remapped keys) still reach the runner.
      if (tagName === "BUTTON" && (event.keyCode === 13 || event.keyCode === 32)) {
        return true;
      }
    }
    return false;
  }

  function isToggleDuck() {
    const hook = dino15Hook();
    return !!(hook && typeof hook.isToggleDuck === "function" && hook.isToggleDuck());
  }

  const HIGH_SCORE_STORAGE_KEY = "dino-runner-high-score";

  // Sound file table: RunnerSounds id -> candidate sources (relative to index.html),
  // in preference order. Ogg Vorbis is tried first; browsers without Ogg support
  // fall back to MP3 and then M4A (AAC).
  const SOUND_FILES = {
    "offline-sound-press": [
      ["assets/sounds/button-press.ogg", 'audio/ogg; codecs="vorbis"'],
      ["assets/sounds/button-press.mp3", "audio/mpeg"],
      ["assets/sounds/button-press.m4a", "audio/mp4"],
    ],
    "offline-sound-hit": [
      ["assets/sounds/hit.ogg", 'audio/ogg; codecs="vorbis"'],
      ["assets/sounds/hit.mp3", "audio/mpeg"],
      ["assets/sounds/hit.m4a", "audio/mp4"],
    ],
    "offline-sound-reached": [
      ["assets/sounds/score-reached.ogg", 'audio/ogg; codecs="vorbis"'],
      ["assets/sounds/score-reached.mp3", "audio/mpeg"],
      ["assets/sounds/score-reached.m4a", "audio/mp4"],
    ],
  };

  // Pick the first candidate the browser says it can play. If the browser cannot
  // answer (or reports no support at all), prefer MP3, which has the widest
  // support, and otherwise fall back to the first source.
  function pickSoundSource(candidates) {
    if (!candidates || !candidates.length) return "";
    let probe = null;
    try {
      if (typeof document !== "undefined") probe = document.createElement("audio");
    } catch (error) {
      probe = null;
    }
    if (probe && typeof probe.canPlayType === "function") {
      for (const [src, type] of candidates) {
        let support = "";
        try {
          support = probe.canPlayType(type);
        } catch (error) {
          support = "";
        }
        if (support === "probably" || support === "maybe") return src;
      }
    }
    const mp3 = candidates.find(([src]) => /.mp3$/i.test(src));
    return (mp3 || candidates[0])[0];
  }

  // Only the game strings are needed; the error page copy is dropped.
  const STANDALONE_DATA = {
    dinoGameA11yAriaLabel: "Dino game, press space to play",
    dinoGameA11yAriaLabelHybrid: "Dino game, tap the dino or press space to play",
    dinoGameA11yAriaLabelKeyboard: "Dino game, press space to play",
    dinoGameA11yAriaLabelTouch: "Dino game, tap to play",
    dinoGameA11yDescription:
      "Dino game. A pixelated dinosaur dodges cacti and pterodactyls as it runs across a desolate landscape. When you hear an audio cue, press space to jump over obstacles.",
    dinoGameA11yGameOver: "Game over, your score is $1.",
    dinoGameA11yHighScore: "Your highest score is $1.",
    dinoGameA11yJump: "Jump!",
    dinoGameA11ySpeedToggle: "Start slower",
    dinoGameA11yStartGame: "Game started.",
    dinoGameInstructionsHybrid: "Tap the dino or press space to play",
    dinoGameInstructionsKeyboard: "Press space to play",
    dinoGameInstructionsTouch: "Tap the dino to play",
  };

  /* ------------------------------------------------------------------ */
  /* Standalone bootstrap (not part of the original bundle)             */
  /* ------------------------------------------------------------------ */

  function initializeDinoRunner() {
    if (loadTimeData.isInitialized()) return;
    loadTimeData.data = STANDALONE_DATA;
    window.dinoRunner = Runner.initializeInstance(".interstitial-wrapper");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeDinoRunner);
  } else {
    initializeDinoRunner();
  }
})();
