/**
 * Source-backed PoB2 Korean display adapter.
 * Never edits PoB item XML, gem IDs, passive IDs or values.
 * Dictionary contents originate from GGG game translations (see data/pob-ko.json).
 */
const rarities={NORMAL:'일반',MAGIC:'마법',RARE:'희귀',UNIQUE:'고유',GEM:'젬',RELIC:'유물',CURRENCY:'화폐'};
const fields={
  'Rarity':'등급','Item Level':'아이템 레벨','LevelReq':'요구 레벨',
  'Quality':'퀄리티','Sockets':'홈','Socketed Gems':'장착한 젬',
  'Energy Shield':'에너지 보호막','Armour':'방어도','Evasion Rating':'회피',
  'Evasion':'회피','Block Chance':'막기 확률','Physical Damage':'물리 피해',
  'Elemental Damage':'원소 피해','Critical Hit Chance':'치명타 확률',
  'Critical Strike Chance':'치명타 확률','Attacks per Second':'초당 공격 횟수',
  'Weapon Range':'무기 사거리','Spirit':'정신력','Unique ID':'고유 ID',
  'Implicits':'고정 속성 수','Sockets':'홈','Corrupted':'타락',
  'Mirrored':'복제본','Unidentified':'미감정','Unmodifiable':'수정 불가',
  'Requirements':'요구 사항','Requires Level':'요구 레벨',
  'Requires':'요구 사항','Strength':'힘','Dexterity':'민첩','Intelligence':'지능',
  'Life':'생명력','Mana':'마나','Fire Resistance':'화염 저항',
  'Cold Resistance':'냉기 저항','Lightning Resistance':'번개 저항',
  'Chaos Resistance':'카오스 저항','all Elemental Resistances':'모든 원소 저항',
  'All Elemental Resistances':'모든 원소 저항',
  'Spell Damage':'주문 피해','Attack Damage':'공격 피해',
  'Fire Damage':'화염 피해','Cold Damage':'냉기 피해',
  'Lightning Damage':'번개 피해','Chaos Damage':'카오스 피해',
  'Elemental Damage with Attacks':'공격 시 원소 피해',
  'Damage':'피해','Movement Speed':'이동 속도','Cast Speed':'시전 속도',
  'Attack Speed':'공격 속도','Critical Strike Multiplier':'치명타 피해 배율',
  'Critical Damage Bonus':'치명타 피해 보너스',
  'Global Critical Strike Chance':'전체 치명타 확률',
  'Accuracy Rating':'정확도','maximum Life':'최대 생명력',
  'maximum Mana':'최대 마나','maximum Energy Shield':'최대 에너지 보호막',
  'increased Rarity of Items found':'발견하는 아이템 희귀도 증가',
  'Rarity of Items found':'발견하는 아이템 희귀도',
  'Stun Threshold':'기절 한계치','Life Regeneration Rate':'생명력 재생 속도',
  'Mana Regeneration Rate':'마나 재생 속도','Area of Effect':'효과 범위',
  'Projectile Speed':'투사체 속도','Skill Speed':'스킬 속도',
  'Critical Hit Chance':'치명타 확률','Level of all Spell Skills':'모든 주문 스킬 레벨',
  'Level of all Minion Skills':'모든 소환수 스킬 레벨',
  'Level of all Fire Spell Skills':'모든 화염 주문 스킬 레벨',
  'Maximum Life':'최대 생명력','Maximum Mana':'최대 마나'
};
const metricKeys={
  // Nightguard is a distinct reservation resource; do not alias it to Spirit or Darkness.
  Nightguard:"야간 수호(나이트가드)",
  ReservedNightguard:"점유된 야간 수호(나이트가드)",
  UnreservedNightguard:"미점유 야간 수호(나이트가드)",
  // Remaining explicit metric labels from CI #172.
  "AilmentWarcryEffect":"상태 이상 관련 함성 효과",
  "AncestralCallCooldown":"선대의 부름 재사용 대기시간",
  "AncestralCallDamageEffect":"선대의 부름 피해 효과",
  "AncestralEmpowermentCombinedDamageEffect":"선대 강화 합산 피해 효과",
  "AncestralEmpowermentDamageEffect":"선대 강화 피해 효과",
  "BoostedAttackUptimeRatio":"강화 공격 활성 시간 비율",
  "BrittleChance":"허약 확률",
  "CompanionAllyDamageMitigation":"동료 아군 피해 경감",
  "ExertedAttackUptimeRatio":"전력 공격 활성 시간 비율",
  "FistOfWarCooldown":"전쟁의 주먹 재사용 대기시간",
  "FistOfWarDamageEffect":"전쟁의 주먹 피해 효과",
  "FreezeColdMax":"동결 냉기 최대 피해",
  "FreezeColdMin":"동결 냉기 최소 피해",
  "GhostShrouds":"유령 연막 수",
  "GlobalWarcryUptimeRatio":"전체 함성 활성 시간 비율",
  "MaxOffensiveWarcryEffect":"최대 공격형 함성 효과",
  "OffensiveWarcryEffect":"공격형 함성 효과",
  "RadianceSentinelAllyDamageMitigation":"광휘 파수꾼 아군 피해 경감",
  "RallyingHitEffect":"결집 명중 효과",
  "RemovableEnduranceCharges":"제거 가능한 인내 충전 수",
  "RemovableFrenzyCharges":"제거 가능한 격분 충전 수",
  "RemovablePowerCharges":"제거 가능한 권능 충전 수",
  "RemovableTotalCharges":"제거 가능한 총 충전 수",
  "SappedChance":"활력 감소 확률",
  "ScorchChance":"그을림 확률",
  "ShockLightningMax":"감전 번개 최대 피해",
  "ShockLightningMin":"감전 번개 최소 피해",
  "SoulLinkMitigation":"영혼 연결 피해 경감",
  "SpectreAllyDamageMitigation":"망령 아군 피해 경감",
  "TheoreticalMaxOffensiveWarcryEffect":"이론상 최대 공격형 함성 효과",
  "TheoreticalOffensiveWarcryEffect":"이론상 공격형 함성 효과",
  "TotalDotCalcSection":"총 지속 피해 계산 구역",
  "TotemAllyDamageMitigation":"토템 아군 피해 경감",
  "VaalArcticArmourLife":"바알 한기의 방어구 생명력",
  "VaalArcticArmourMitigation":"바알 한기의 방어구 피해 경감",
  "VaalRejuvenationTotemAllyDamageMitigation":"바알 원기 회복 토템 아군 피해 경감",
  "allMult":"전체 배율",
  "anyRecoup":"회생 존재 여부",
  "sharedAegis":"공유 보호막 흡수량",
  "sharedElementalAegis":"공유 원소 보호막 흡수량",
  "sharedGuardAbsorbRate":"공유 방호 흡수 비율",
  "sharedManaEffectiveLife":"공유 마나 방어 반영 유효 생명력",
  "sharedMindOverMatter":"공유 마나로 받는 피해 비율",
  "sharedMoMHitPool":"공유 마나 방어 반영 명중 피해 자원",
  "CrabBarriers":"게 방벽 수",
  "CrabBarriersMax":"최대 게 방벽 수",
  "AbsorptionCharges":"흡수 충전 수",
  "AbsorptionChargesMax":"최대 흡수 충전 수",
  "AbsorptionChargesMin":"최소 흡수 충전 수",
  "AfflictionCharges":"고통 충전 수",
  "AfflictionChargesMax":"최대 고통 충전 수",
  "AfflictionChargesMin":"최소 고통 충전 수",
  "BlitzCharges":"전격 충전 수",
  "BlitzChargesMax":"최대 전격 충전 수",
  "BloodCharges":"피 충전 수",
  "BloodChargesMax":"최대 피 충전 수",
  "BrutalCharges":"잔인 충전 수",
  "BrutalChargesMax":"최대 잔인 충전 수",
  "BrutalChargesMin":"최소 잔인 충전 수",
  "ChallengerCharges":"도전자 충전 수",
  "ChallengerChargesMax":"최대 도전자 충전 수",
  "InspirationCharges":"영감 충전 수",
  "InspirationChargesMax":"최대 영감 충전 수",
  "SiphoningCharges":"착취 충전 수",
  "SiphoningChargesMax":"최대 착취 충전 수",
  "SpiritCharges":"정신력 충전 수",
  "SpiritChargesMax":"최대 정신력 충전 수",
  // Missing calculation labels observed in CI #171.
  "AttackTakenHitMult":"받는 공격 명중 피해 배율",
  "SpellTakenHitMult":"받는 주문 명중 피해 배율",
  "CharmEffect":"호신부 효과",
  "CharmLimit":"호신부 한도",
  "EmptyCharms":"빈 호신부 슬롯 수",
  "EnemyAilmentThreshold":"적 상태 이상 한계치",
  "EnemyCritChance":"적 치명타 확률",
  "EnemyCritEffect":"적 치명타 효과",
  "EnemyCurseLimit":"적에게 적용 가능한 저주 한도",
  "EnemyMarkLimit":"적에게 적용 가능한 징표 한도",
  "EffectiveProjectileBlockChance":"유효 투사체 막기 확률",
  "EffectiveSpellProjectileBlockChance":"유효 주문 투사체 막기 확률",
  "EffectiveLootRarityMod":"유효 전리품 희귀도 배율",
  "ConfiguredDamageChance":"설정된 피해 발생 확률",
  "ExtraPoints":"추가 패시브 포인트",
  "FlaskChargeGen":"플라스크 충전량 생성",
  "FlaskEffect":"플라스크 효과",
  "FullDotDPS":"전체 지속 피해 DPS",
  "GemQuality":"젬 퀄리티",
  "GlobalGemAttributeRequirements":"전체 젬 능력치 요구 사항",
  "GlobalItemAttributeRequirements":"전체 아이템 능력치 요구 사항",
  "GlobalWeaponAttributeRequirements":"전체 무기 능력치 요구 사항",
  "LowestAttribute":"가장 낮은 능력치",
  "TotalAttr":"능력치 합계",
  "NumberOfDamagingHits":"피해를 주는 명중 횟수",
  "NumberOfMitigatedDamagingHits":"경감 적용 피해 명중 횟수",
  "PassivePointsToWeaponSetPoints":"무기 세트 포인트로 전환되는 패시브 포인트",
  "WeaponSetPassivePoints":"무기 세트 패시브 포인트",
  "PresenceRadius":"존재감 반경",
  "PresenceRadiusMetres":"존재감 반경 (m)",
  "SurroundedRadius":"포위 판정 반경",
  "SurroundedRadiusMetres":"포위 판정 반경 (m)",
  "ReqDex":"요구 민첩",
  "ReqInt":"요구 지능",
  "ReqStr":"요구 힘",
  "ReqDexString":"요구 민첩 표시값",
  "ReqStrString":"요구 힘 표시값",
  "SkillBuffs":"스킬 버프",
  "SkillDebuffs":"스킬 디버프",
  "ChainMaxString":"최대 연쇄 횟수 표시값",
  "PierceCountString":"관통 횟수 표시값",
  "SplitCountString":"분할 횟수 표시값",
  "TwoAdditionalProjectiles":"추가 투사체 2개",
  "ElectrocuteBuildup":"감전사 축적량",
  "FreezeBuildup":"동결 축적량",
  "HeavyStunBuildup":"강한 기절 축적량",
  "HeavyStunBuildupAvg":"평균 강한 기절 축적량",
  "PinBuildup":"고정 축적량",
  "PinBuildupAvg":"평균 고정 축적량",
  "FrostShieldDamageMitigation":"서리 방패 피해 경감",
  "FrostShieldLife":"서리 방패 생명력",
  "RageDegen":"격노 지속 손실",
  "RageRecovery":"격노 회복량",
  "RageRegenInc":"격노 재생 증가",
  "RageRegenPercent":"격노 재생 비율",
  "RageRegenRecovery":"격노 재생 회복량",
  "LifeFlaskChargeGen":"생명력 플라스크 충전량 생성",
  "ManaFlaskChargeGen":"마나 플라스크 충전량 생성",
  "UtilityFlaskChargeGen":"특수 플라스크 충전량 생성",
  "LootQuantityNormalEnemies":"일반 적 전리품 수량",
  "LootRarityMagicEnemies":"마법 적 전리품 희귀도",
  "totalEnemyDamage":"적의 총 피해",
  "totalEnemyDamageIn":"적에게서 들어오는 총 피해",
  "totalTakenDamage":"받는 총 피해",
  "totalTakenHit":"받는 총 명중 피해",
  "preventedLifeLoss":"방지된 생명력 손실",
  "preventedLifeLossBelowHalf":"절반 미만에서 방지된 생명력 손실",
  "preventedLifeLossTotal":"방지된 생명력 손실 합계",
  "chillMinimumThreshold":"냉각 최소 한계치",
  "LifeCancellableReservation":"생명력 취소 가능한 점유량",
  "LifeUncancellableReservation":"생명력 취소 불가능한 점유량",
  "LifeReserved":"생명력 점유량",
  "LifeReservedPercent":"생명력 점유 비율",
  "ManaCancellableReservation":"마나 취소 가능한 점유량",
  "ManaUncancellableReservation":"마나 취소 불가능한 점유량",
  "ManaReserved":"마나 점유량",
  "ManaReservedPercent":"마나 점유 비율",
  "SpiritCancellableReservation":"정신력 취소 가능한 점유량",
  "SpiritUncancellableReservation":"정신력 취소 불가능한 점유량",
  "SpiritReserved":"정신력 점유량",
  "SpiritReservedPercent":"정신력 점유 비율",
  "HeavyStunPhysicalMax":"강한 기절 물리 피해 최대",
  "HeavyStunPhysicalMin":"강한 기절 물리 피해 최소",
  "HeavyStunFireMax":"강한 기절 화염 피해 최대",
  "HeavyStunFireMin":"강한 기절 화염 피해 최소",
  "MissingFireResist":"화염 저항 부족량",
  "MissingTotemFireResist":"토템 화염 저항 부족량",
  "TotemFireResist":"토템 화염 저항",
  "TotemFireResistOverCap":"토템 화염 상한 초과 저항",
  "TotemFireResistTotal":"토템 화염 총 저항",
  "MissingColdResist":"냉기 저항 부족량",
  "MissingTotemColdResist":"토템 냉기 저항 부족량",
  "TotemColdResist":"토템 냉기 저항",
  "TotemColdResistOverCap":"토템 냉기 상한 초과 저항",
  "TotemColdResistTotal":"토템 냉기 총 저항",
  "HeavyStunLightningMax":"강한 기절 번개 피해 최대",
  "HeavyStunLightningMin":"강한 기절 번개 피해 최소",
  "MissingLightningResist":"번개 저항 부족량",
  "MissingTotemLightningResist":"토템 번개 저항 부족량",
  "TotemLightningResist":"토템 번개 저항",
  "TotemLightningResistOverCap":"토템 번개 상한 초과 저항",
  "TotemLightningResistTotal":"토템 번개 총 저항",
  "HeavyStunChaosMax":"강한 기절 카오스 피해 최대",
  "HeavyStunChaosMin":"강한 기절 카오스 피해 최소",
  "MissingChaosResist":"카오스 저항 부족량",
  "MissingTotemChaosResist":"토템 카오스 저항 부족량",
  "TotemChaosResist":"토템 카오스 저항",
  "TotemChaosResistOverCap":"토템 카오스 상한 초과 저항",
  "TotemChaosResistTotal":"토템 카오스 총 저항",
  "SelfBleedDuration":"자신에게 적용되는 출혈 지속시간",
  "SelfBleedEffect":"자신에게 적용되는 출혈 효과",
  "SelfChillDuration":"자신에게 적용되는 냉각 지속시간",
  "SelfChillEffect":"자신에게 적용되는 냉각 효과",
  "SelfFreezeDuration":"자신에게 적용되는 동결 지속시간",
  "SelfFreezeEffect":"자신에게 적용되는 동결 효과",
  "SelfIgniteDuration":"자신에게 적용되는 점화 지속시간",
  "SelfIgniteEffect":"자신에게 적용되는 점화 효과",
  "SelfPoisonDuration":"자신에게 적용되는 중독 지속시간",
  "SelfPoisonEffect":"자신에게 적용되는 중독 효과",
  "SelfShockDuration":"자신에게 적용되는 감전 지속시간",
  "SelfShockEffect":"자신에게 적용되는 감전 효과",
  "Gear:Armour":"장비 방어도",
  "Gear:EnergyShield":"장비 에너지 보호막",
  "Gear:Evasion":"장비 회피",
  "Gear:Ward":"장비 룬 수호",
  "Spec:ArmourInc":"패시브 방어도 증가",
  "Spec:EnergyShieldInc":"패시브 에너지 보호막 증가",
  "Spec:EvasionInc":"패시브 회피 증가",
  "Spec:LifeInc":"패시브 생명력 증가",
  "Spec:ManaInc":"패시브 마나 증가",
  // Explicit missing keys observed in CI #170; display labels only.
  AvoidChaosDamageChance:"카오스 피해 회피 확률",
  AvoidColdDamageChance:"냉기 피해 회피 확률",
  AvoidFireDamageChance:"화염 피해 회피 확률",
  AvoidLightningDamageChance:"번개 피해 회피 확률",
  AvoidPhysicalDamageChance:"물리 피해 회피 확률",
  BaseChaosDamageReduction:"카오스 기본 피해 감소",
  BaseChaosDamageReductionWhenHit:"피격 시 카오스 기본 피해 감소",
  BaseColdDamageReduction:"냉기 기본 피해 감소",
  BaseColdDamageReductionWhenHit:"피격 시 냉기 기본 피해 감소",
  BaseFireDamageReduction:"화염 기본 피해 감소",
  BaseFireDamageReductionWhenHit:"피격 시 화염 기본 피해 감소",
  BaseLightningDamageReduction:"번개 기본 피해 감소",
  BaseLightningDamageReductionWhenHit:"피격 시 번개 기본 피해 감소",
  BasePhysicalDamageReduction:"물리 기본 피해 감소",
  BasePhysicalDamageReductionWhenHit:"피격 시 물리 기본 피해 감소",
  BleedAvoidChance:"출혈 회피 확률",
  ChaosEnergyShieldRecoup:"카오스 피해의 에너지 보호막 회생 비율",
  ChaosLifeRecoup:"카오스 피해의 생명력 회생 비율",
  ChaosManaRecoup:"카오스 피해의 마나 회생 비율",
  ChaosMaxBase:"카오스 최대 기본 피해",
  ChaosMinBase:"카오스 최소 기본 피해",
  ChaosResistOver75:"카오스 75% 초과 저항",
  ChillAvoidChance:"냉각 회피 확률",
  ColdEnergyShieldRecoup:"냉기 피해의 에너지 보호막 회생 비율",
  ColdLifeRecoup:"냉기 피해의 생명력 회생 비율",
  ColdManaRecoup:"냉기 피해의 마나 회생 비율",
  ColdMaxBase:"냉기 최대 기본 피해",
  ColdMinBase:"냉기 최소 기본 피해",
  ColdResistOver75:"냉기 75% 초과 저항",
  ESCost:"에너지 보호막 소모량",
  ESPerSecondCost:"에너지 보호막 초당 소모량",
  ESPercentCost:"에너지 보호막 비율 소모량",
  ESPercentPerSecondCost:"에너지 보호막 초당 비율 소모량",
  EnergyShieldLeechActiveInstances:"에너지 보호막 활성 흡수 효과 수",
  EnergyShieldLeechAmountAvg:"에너지 보호막 평균 흡수량",
  EnergyShieldLeechAmountCritAvg:"에너지 보호막 치명타 평균 흡수량",
  EnergyShieldLeechAmountCritMax:"에너지 보호막 치명타 최대 흡수량",
  EnergyShieldLeechAmountCritMin:"에너지 보호막 치명타 최소 흡수량",
  EnergyShieldLeechAmountHitAvg:"에너지 보호막 명중 평균 흡수량",
  EnergyShieldLeechAmountHitMax:"에너지 보호막 명중 최대 흡수량",
  EnergyShieldLeechAmountHitMin:"에너지 보호막 명중 최소 흡수량",
  EnergyShieldLeechAmountInstant:"에너지 보호막 즉시 흡수량",
  EnergyShieldLeechBaseEffective:"에너지 보호막 유효 기본 흡수량",
  EnergyShieldLeechBaseMax:"에너지 보호막 최대 기본 흡수량",
  EnergyShieldLeechBaseMin:"에너지 보호막 최소 기본 흡수량",
  EnergyShieldLeechCritActiveChance:"에너지 보호막 치명타 흡수 활성 확률",
  EnergyShieldLeechDuration:"에너지 보호막 흡수 지속시간",
  EnergyShieldLeechFromChaos:"카오스 피해의 에너지 보호막 흡수",
  EnergyShieldLeechFromCold:"냉기 피해의 에너지 보호막 흡수",
  EnergyShieldLeechFromFire:"화염 피해의 에너지 보호막 흡수",
  EnergyShieldLeechFromLightning:"번개 피해의 에너지 보호막 흡수",
  EnergyShieldLeechFromPhysical:"물리 피해의 에너지 보호막 흡수",
  EnergyShieldLeechGainRate:"에너지 보호막 흡수 획득 속도",
  EnergyShieldLeechInstances:"에너지 보호막 흡수 효과 수",
  EnergyShieldLeechRateInstant:"에너지 보호막 즉시 흡수 속도",
  EnergyShieldLeechRateOverTime:"에너지 보호막 시간에 따른 흡수 속도",
  FireEnergyShieldRecoup:"화염 피해의 에너지 보호막 회생 비율",
  FireLifeRecoup:"화염 피해의 생명력 회생 비율",
  FireManaRecoup:"화염 피해의 마나 회생 비율",
  FireMaxBase:"화염 최대 기본 피해",
  FireMinBase:"화염 최소 기본 피해",
  FireResistOver75:"화염 75% 초과 저항",
  FreezeAvoidChance:"동결 회피 확률",
  IgniteAvoidChance:"점화 회피 확률",
  LifeLeechActiveInstances:"생명력 활성 흡수 효과 수",
  LifeLeechAmountAvg:"생명력 평균 흡수량",
  LifeLeechAmountCritAvg:"생명력 치명타 평균 흡수량",
  LifeLeechAmountCritMax:"생명력 치명타 최대 흡수량",
  LifeLeechAmountCritMin:"생명력 치명타 최소 흡수량",
  LifeLeechAmountHitAvg:"생명력 명중 평균 흡수량",
  LifeLeechAmountHitMax:"생명력 명중 최대 흡수량",
  LifeLeechAmountHitMin:"생명력 명중 최소 흡수량",
  LifeLeechAmountInstant:"생명력 즉시 흡수량",
  LifeLeechBaseEffective:"생명력 유효 기본 흡수량",
  LifeLeechBaseMax:"생명력 최대 기본 흡수량",
  LifeLeechBaseMin:"생명력 최소 기본 흡수량",
  LifeLeechCritActiveChance:"생명력 치명타 흡수 활성 확률",
  LifeLeechDuration:"생명력 흡수 지속시간",
  LifeLeechFromChaos:"카오스 피해의 생명력 흡수",
  LifeLeechFromCold:"냉기 피해의 생명력 흡수",
  LifeLeechFromFire:"화염 피해의 생명력 흡수",
  LifeLeechFromLightning:"번개 피해의 생명력 흡수",
  LifeLeechFromPhysical:"물리 피해의 생명력 흡수",
  LifeLeechInstantProportion:"생명력 즉시 흡수 비중",
  LifeLeechRateInstant:"생명력 즉시 흡수 속도",
  LifePerSecondCost:"생명력 초당 소모량",
  LifePercentCost:"생명력 비율 소모량",
  LifePercentPerSecondCost:"생명력 초당 비율 소모량",
  LightningEnergyShieldRecoup:"번개 피해의 에너지 보호막 회생 비율",
  LightningLifeRecoup:"번개 피해의 생명력 회생 비율",
  LightningManaRecoup:"번개 피해의 마나 회생 비율",
  LightningMaxBase:"번개 최대 기본 피해",
  LightningMinBase:"번개 최소 기본 피해",
  LightningResistOver75:"번개 75% 초과 저항",
  ManaCostRaw:"마나 보정 전 소모량",
  ManaLeechActiveInstances:"마나 활성 흡수 효과 수",
  ManaLeechAmountAvg:"마나 평균 흡수량",
  ManaLeechAmountCritAvg:"마나 치명타 평균 흡수량",
  ManaLeechAmountCritMax:"마나 치명타 최대 흡수량",
  ManaLeechAmountCritMin:"마나 치명타 최소 흡수량",
  ManaLeechAmountHitAvg:"마나 명중 평균 흡수량",
  ManaLeechAmountHitMax:"마나 명중 최대 흡수량",
  ManaLeechAmountHitMin:"마나 명중 최소 흡수량",
  ManaLeechAmountInstant:"마나 즉시 흡수량",
  ManaLeechAmountPerHit:"마나 명중당 흡수량",
  ManaLeechAmountTotal:"마나 총 흡수량",
  ManaLeechBaseEffective:"마나 유효 기본 흡수량",
  ManaLeechBaseMax:"마나 최대 기본 흡수량",
  ManaLeechBaseMin:"마나 최소 기본 흡수량",
  ManaLeechCritActiveChance:"마나 치명타 흡수 활성 확률",
  ManaLeechDuration:"마나 흡수 지속시간",
  ManaLeechFromChaos:"카오스 피해의 마나 흡수",
  ManaLeechFromCold:"냉기 피해의 마나 흡수",
  ManaLeechFromFire:"화염 피해의 마나 흡수",
  ManaLeechFromLightning:"번개 피해의 마나 흡수",
  ManaLeechFromPhysical:"물리 피해의 마나 흡수",
  ManaLeechInstances:"마나 흡수 효과 수",
  ManaLeechInstantProportion:"마나 즉시 흡수 비중",
  ManaLeechRateInstant:"마나 즉시 흡수 속도",
  ManaLeechRateOverTime:"마나 시간에 따른 흡수 속도",
  ManaLeechRateTotal:"마나 총 흡수 속도",
  ManaPerSecondCost:"마나 초당 소모량",
  ManaPercentCost:"마나 비율 소모량",
  ManaPercentPerSecondCost:"마나 초당 비율 소모량",
  PhysicalEnergyShieldRecoup:"물리 피해의 에너지 보호막 회생 비율",
  PhysicalLifeRecoup:"물리 피해의 생명력 회생 비율",
  PhysicalManaRecoup:"물리 피해의 마나 회생 비율",
  PhysicalMaxBase:"물리 최대 기본 피해",
  PhysicalMinBase:"물리 최소 기본 피해",
  PoisonAvoidChance:"중독 회피 확률",
  RageCost:"격노 소모량",
  ShockAvoidChance:"감전 회피 확률",
  SoulCost:"영혼 소모량",
  WardCost:"룬 수호 소모량",
  WardPerSecondCost:"룬 수호 초당 소모량",
  WardPercentCost:"룬 수호 비율 소모량",
  ActionSpeedMod:"행동 속도 배율",
  AilmentThreshold:"상태 이상 한계치",
  ArmourDefense:"방어도 기반 방어 능력치",
  AttackDodgeChanceOverCap:"상한 초과 공격 긴급회피 확률",
  AverageEvadeChance:"평균 회피 확률",
  AverageNotHitChance:"평균 피격 회피 확률",
  BlindEffectMod:"실명 효과 배율",
  CappingES:"에너지 보호막 상한 제한",
  CappingLife:"생명력 상한 제한",
  ChaosInoculation:"카오스 면역",
  ConfiguredEvadeChance:"설정된 회피 확률",
  ConfiguredNotHitChance:"설정된 피격 회피 확률",
  CorruptedBloodImmunity:"타락한 피 면역",
  CritExtraDamageReduction:"치명타 추가 피해 감소",
  CurseEffectOnSelf:"자신에게 적용되는 저주 효과",
  DamageReductionMax:"최대 피해 감소",
  DebuffExpirationModifier:"디버프 만료 배율",
  DebuffExpirationRate:"디버프 만료 속도",
  DeflectChance:"피해 굴절 확률",
  DeflectEffect:"피해 굴절 효과",
  DeflectionRating:"굴절 수치",
  EffectiveAttackDodgeChance:"유효 공격 긴급회피 확률",
  EffectiveSpellDodgeChance:"유효 주문 긴급회피 확률",
  ExposureEffectOnSelf:"자신에게 적용되는 노출 효과",
  FullLifePercentage:"생명력 최대 판정 비율",
  HinderImmunity:"방해 면역",
  KnockbackImmunity:"밀어내기 면역",
  LifeBelowHalfLossLostOverTime:"절반 미만 생명력 손실의 시간에 따른 손실 비율",
  LifeHitPool:"명중 피해에 대한 생명력 자원",
  LifeLossLostOverTime:"생명력 손실의 시간에 따른 손실 비율",
  LightRadiusMod:"시야 반경 배율",
  LowLifePercentage:"낮은 생명력 판정 비율",
  LowestOfArmourAndEvasion:"방어도와 회피 중 낮은 값",
  LowestOfMaximumLifeAndMaximumMana:"최대 생명력과 최대 마나 중 낮은 값",
  MaimImmunity:"힘줄 절단 면역",
  MaximumEnergyShield:"최대 에너지 보호막",
  MeleeEvasion:"근접 회피 수치",
  MeleeNotHitChance:"근접 피격 회피 확률",
  MinimumBypass:"최소 우회 비율",
  ProjectileEvadeChance:"투사체 회피 확률",
  ProjectileEvasion:"투사체 회피 수치",
  ProjectileNotHitChance:"투사체 피격 회피 확률",
  PvPTotalTakenHit:"PvP에서 받는 명중 피해 합계",
  RawArmourDefense:"보정 전 방어도 기반 방어 능력치",
  SelfBlindDuration:"자신의 실명 지속시간",
  SpellDodgeChanceOverCap:"상한 초과 주문 긴급회피 확률",
  SpellEvadeChance:"주문 회피 확률",
  SpellEvasion:"주문 회피 수치",
  SpellNotHitChance:"주문 피격 회피 확률",
  SpellProjectileEvadeChance:"주문 투사체 회피 확률",
  SpellProjectileEvasion:"주문 투사체 회피 수치",
  SpellProjectileNotHitChance:"주문 투사체 피격 회피 확률",
  TotalBuildDegen:"빌드 자체의 총 지속 손실",
  TotalDegen:"총 지속 손실",
  UntypedNotHitChance:"유형 미지정 피격 회피 확률",
  WeaponSwapSpeed:"무기 교체 속도",
  WeaponSwapSpeedMod:"무기 교체 속도 배율",
  WitherEffectOnSelf:"자신에게 적용되는 위축 효과",
  enemySkillTime:"적 스킬 사용 시간",
  ActiveBrandLimit:"활성 낙인 한도",
  ActiveMineLimit:"활성 지뢰 한도",
  ActiveMinionLimit:"활성 소환수 한도",
  ActiveTotemLimit:"활성 토템 한도",
  ActiveTrapLimit:"활성 덫 한도",
  AreaOfEffectMod:"효과 범위 배율",
  AreaOfEffectModSecondary:"보조 효과 범위 배율",
  AreaOfEffectModTertiary:"세 번째 효과 범위 배율",
  AreaOfEffectRadius:"효과 반경",
  AreaOfEffectRadiusMetres:"효과 반경 (m)",
  AreaOfEffectRadiusSecondary:"보조 효과 반경",
  AreaOfEffectRadiusSecondaryMetres:"보조 효과 반경 (m)",
  AreaOfEffectRadiusTertiary:"세 번째 효과 반경",
  AreaOfEffectRadiusTertiaryMetres:"세 번째 효과 반경 (m)",
  AuraDuration:"오라 지속시간",
  AuraEffectMod:"오라 효과 배율",
  BaseCorpseLife:"기본 시체 생명력",
  BoltCount:"볼트 개수",
  BounceCount:"튕기는 횟수",
  BrandAttachmentRange:"낙인 부착 거리",
  BrandAttachmentRangeMetre:"낙인 부착 거리 (m)",
  BrandTicks:"낙인 틱 횟수",
  CastRate:"초당 시전 횟수",
  Chain:"연쇄 횟수",
  ChainMax:"최대 연쇄 횟수",
  ChainRemaining:"남은 연쇄 횟수",
  ChanceToNotConsumeAmmo:"탄약 미소모 확률",
  ChanceToReloadInstantly:"즉시 재장전 확률",
  ChannelSpeed:"집중 유지 속도",
  ChannelTime:"집중 유지 시간",
  ChaosGainPerFlame:"불꽃당 카오스 피해 획득",
  CombinedAvg:"합산 평균 피해",
  CombinedAvgToMonsterLife:"몬스터 생명력 대비 합산 평균 피해",
  CorpseLevel:"시체 레벨",
  CorpseLife:"시체 생명력",
  CorpseLifeInc:"시체 생명력 증가",
  CullMultiplier:"마무리 타격 배율",
  CullPercent:"마무리 타격 기준 비율",
  CurseDelay:"저주 적용 지연",
  CurseDelayBase:"기본 저주 적용 지연",
  CurseEffectMod:"저주 효과 배율",
  DecayDuration:"부패 지속시간",
  DetonationTime:"폭발 시간",
  DpsMultiplier:"DPS 배율",
  DurationMod:"지속시간 배율",
  DurationSecondary:"보조 지속시간",
  DurationTertiary:"세 번째 지속시간",
  EffectiveBoltCount:"유효 볼트 개수",
  EffectiveCooldown:"유효 재사용 대기시간",
  EffectiveReloadTime:"유효 재장전 시간",
  EnemyEnergyShieldRegen:"적 에너지 보호막 재생",
  EnemyLifeRegen:"적 생명력 재생",
  EnemyManaRegen:"적 마나 재생",
  EnemyStunDuration:"적 기절 지속시간",
  EnemyStunThresholdMod:"적 기절 한계치 배율",
  EnergyShieldLeechAmountTotal:"에너지 보호막 총 흡수량",
  EnergyShieldLeechInstantProportion:"에너지 보호막 즉시 흡수 비중",
  EnergyShieldLeechRateTotal:"에너지 보호막 총 흡수 속도",
  EnergyShieldOnKill:"처치 시 에너지 보호막 획득",
  FiringRate:"발사 속도",
  ForkCountMax:"최대 갈래 횟수",
  ForkRemaining:"남은 갈래 횟수",
  ForkedCount:"갈라진 횟수",
  HazardRearmChance:"위험물 재무장 확률",
  IceCrystalLife:"얼음 결정 생명력",
  ImpaleChance:"꿰뚫기 확률",
  ImpaleModifier:"꿰뚫기 배율",
  ImpaleStacks:"꿰뚫기 중첩 수",
  ImpaleStacksMax:"최대 꿰뚫기 중첩 수",
  KnockbackChance:"밀어내기 확률",
  KnockbackDistance:"밀어내기 거리",
  LifeFlask1MaxCharges:"생명력 플라스크 1 최대 충전",
  LifeFlask2MaxCharges:"생명력 플라스크 2 최대 충전",
  LifeFlaskRecovery:"생명력 플라스크 회복량",
  LifeGainPerRemnant:"잔류물당 생명력 획득",
  LifeLeechAmountTotal:"생명력 총 흡수량",
  LifeLeechInstances:"생명력 흡수 인스턴스 수",
  LifeLeechRateOverTime:"시간에 따른 생명력 흡수 속도",
  LifeLeechRateTotal:"생명력 총 흡수 속도",
  LifeOnKill:"처치 시 생명력 획득",
  LinkEffectMod:"연결 효과 배율",
  ManaCostPayablePool:"마나 소모에 사용 가능한 자원",
  ManaFlask1MaxCharges:"마나 플라스크 1 최대 충전",
  ManaFlask2MaxCharges:"마나 플라스크 2 최대 충전",
  ManaGainPerRemnant:"잔류물당 마나 획득",
  ManaLeechGainRate:"마나 흡수 획득 속도",
  ManaOnKill:"처치 시 마나 획득",
  MarkEffectMod:"징표 효과 배율",
  MineAuraRadius:"지뢰 오라 반경",
  MineAuraRadiusMetre:"지뢰 오라 반경 (m)",
  MineDetonationRadius:"지뢰 폭발 반경",
  MineDetonationRadiusMetre:"지뢰 폭발 반경 (m)",
  MineLayingSpeed:"지뢰 설치 속도",
  MineLayingTime:"지뢰 설치 시간",
  MineThrowCount:"지뢰 투척 개수",
  MinionRevivalSpeed:"소환수 부활 속도",
  MovementSpeedWhileUsingSkill:"스킬 사용 중 이동 속도",
  MovementSpeedWhileUsingSkillPercent:"스킬 사용 중 이동 속도 비율",
  ParryDebuffDuration:"받아넘기기 디버프 지속시간",
  ParryDebuffMagnitudeMod:"받아넘기기 디버프 강도 배율",
  PierceCount:"관통 횟수",
  PiercedCount:"관통한 횟수",
  ProjectileCount:"투사체 개수",
  ProjectileSpeedMod:"투사체 속도 배율",
  QuantityMultiplier:"수량 배율",
  ReloadRate:"재장전 속도",
  ReloadTime:"재장전 시간",
  RemnantEffectMod:"잔류물 효과 배율",
  RepeatCount:"반복 횟수",
  Repeats:"반복 횟수",
  ReservationDpsMultiplier:"점유 DPS 배율",
  ReserveDuration:"점유 지속시간",
  SealCooldown:"봉인 재사용 대기시간",
  SealMax:"최대 봉인 수",
  SoulGainPreventionDuration:"영혼 획득 방지 지속시간",
  SpeedModTertiary:"세 번째 속도 배율",
  SplitCount:"분할 횟수",
  StoredUses:"저장된 사용 횟수",
  StrikeTargets:"타격 대상 수",
  SummonedMinionsPerCast:"시전당 소환수 수",
  SustainableTrauma:"유지 가능한 외상 중첩",
  TerrainChain:"지형 연쇄 횟수",
  Time:"사용 시간",
  TimeMaxSeals:"최대 봉인 도달 시간",
  TotalDotInstance:"지속 피해 인스턴스 합계",
  TotalFiringTime:"총 발사 시간",
  TotemActionSpeed:"토템 행동 속도",
  TotemArmour:"토템 방어도",
  TotemBlockChance:"토템 막기 확률",
  TotemDuration:"토템 지속시간",
  TotemDurationMod:"토템 지속시간 배율",
  TotemEnergyShield:"토템 에너지 보호막",
  TotemLife:"토템 생명력",
  TotemLifeMod:"토템 생명력 배율",
  TotemPlacementSpeed:"토템 설치 속도",
  TotemPlacementTime:"토템 설치 시간",
  TotemsSummoned:"소환된 토템 수",
  TrapCooldown:"덫 재사용 대기시간",
  TrapThrowCount:"덫 투척 개수",
  TrapThrowingSpeed:"덫 투척 속도",
  TrapThrowingTime:"덫 투척 시간",
  TrapTriggerRadius:"덫 발동 반경",
  TrapTriggerRadiusMetre:"덫 발동 반경 (m)",
  TriggerOverlaps:"발동 중첩 수",
  TriggerTime:"발동 시간",
  WarcryCastTime:"함성 시전 시간",
  WarcryEffectMod:"함성 효과 배율",
  WeaponRange:"무기 사거리",
  WeaponRangeMetre:"무기 사거리 (m)",
  enemyBlockChance:"적 막기 확률",
  AccuracyHitChance:"정확도 기반 명중 확률",
  AccuracyHitChanceUncapped:"상한 적용 전 정확도 기반 명중 확률",
  ArmourBreakPerHit:"명중당 방어구 파괴량",
  AverageBurstHits:"평균 연속 명중 횟수",
  AverageHitToMonsterLifePercentage:"몬스터 생명력 대비 평균 명중 피해 비율",
  BonusCritDotMultiplier:"치명타 지속 피해 추가 배율",
  BurningGroundDPS:"불타는 지대 DPS",
  BurningGroundFromIgnite:"점화 기반 불타는 지대",
  CausticGroundDPS:"부식성 지대 DPS",
  CausticGroundFromPoison:"중독 기반 부식성 지대",
  ChaosPoisonChance:"카오스 피해 중독 확률",
  ChillDurationMod:"냉각 지속시간 배율",
  ChillEffectMod:"냉각 효과 배율",
  ChillSourceEffect:"원인 스킬의 냉각 효과",
  CorruptingBloodDPS:"타락한 피 DPS",
  CullingDPS:"마무리 타격 반영 DPS",
  DecayDPS:"부패 DPS",
  DoubleDamageChance:"2배 피해 확률",
  DoubleDamageChanceOnCrit:"치명타 시 2배 피해 확률",
  DoubleDamageEffect:"2배 피해의 기댓값 기여",
  EnergyShieldLeechAmountPerHit:"명중당 에너지 보호막 흡수량",
  EnergyShieldLeechGainPerHit:"명중당 에너지 보호막 흡수 획득량",
  EnergyShieldOnHit:"명중 시 에너지 보호막 획득",
  EnergyShieldOnHitRate:"초당 명중 시 에너지 보호막 획득량",
  FreezeDurationMod:"동결 지속시간 배율",
  HitSpeed:"초당 명중 횟수",
  HitTime:"명중 간격",
  ImpaleChanceOnCrit:"치명타 시 꿰뚫기 확률",
  ImpaleDPS:"꿰뚫기 DPS",
  ImpaleStoredDamage:"꿰뚫기 저장 피해",
  KnockbackChanceOnCrit:"치명타 시 밀어내기 확률",
  KnockbackChanceOnHit:"명중 시 밀어내기 확률",
  LifeLeechAmountPerHit:"명중당 생명력 흡수량",
  LifeLeechGainPerHit:"명중당 생명력 흡수 획득량",
  LifeOnHit:"명중 시 생명력 획득",
  LifeOnHitRate:"초당 명중 시 생명력 획득량",
  ManaLeechGainPerHit:"명중당 마나 흡수 획득량",
  ManaOnHit:"명중 시 마나 획득",
  ManaOnHitRate:"초당 명중 시 마나 획득량",
  PreBifurcateCritChance:"치명타 분기 적용 전 확률",
  PreEffectiveCritMultiplier:"유효 보정 전 치명타 피해 배율",
  PvpAverageDamage:"PvP 평균 피해",
  PvpAverageHit:"PvP 평균 명중 피해",
  PvpTotalDPS:"PvP 총 DPS",
  ReservationDPS:"점유 기반 DPS",
  ScaledDamageEffect:"보정된 피해 효과",
  SelfHitDamage:"자신에게 주는 명중 피해",
  TripleDamageChance:"3배 피해 확률",
  TripleDamageChanceOnCrit:"치명타 시 3배 피해 확률",
  TripleDamageEffect:"3배 피해의 기댓값 기여",
  WithDotDPS:"지속 피해 포함 DPS",
  WithImpaleDPS:"꿰뚫기 포함 DPS",
  AvoidAllDamageFromHitsChance:"명중 피해 전체 회피 확률",
  AvoidProjectilesChance:"투사체 회피 확률",
  BlindAvoidChance:"실명 회피 확률",
  BlockChanceMax:"최대 막기 확률",
  BlockChanceOverCap:"상한 초과 막기 확률",
  BlockDuration:"막기 경직 지속시간",
  BlockEffect:"막기 효과",
  ComprehensiveNetEnergyShieldRegen:"종합 순 에너지 보호막 재생",
  ComprehensiveNetLifeRegen:"종합 순 생명력 재생",
  ComprehensiveNetManaRegen:"종합 순 마나 재생",
  ComprehensiveNetWardRegen:"종합 순 룬 수호 재생",
  ComprehensiveTotalNetRegen:"종합 순 재생 합계",
  CurseAvoidChance:"저주 회피 확률",
  DamageTakenOnBlock:"막기 시 받는 피해",
  EffectiveAverageBlockChance:"유효 평균 막기 확률",
  EffectiveSpellSuppressionChance:"유효 주문 억제 확률",
  EnergyShieldOnBlock:"막기 시 에너지 보호막 획득",
  EnergyShieldOnSpellBlock:"주문 막기 시 에너지 보호막 획득",
  EnergyShieldOnSuppress:"주문 억제 시 에너지 보호막 획득",
  EnergyShieldRechargeDelay:"에너지 보호막 재충전 지연",
  EnergyShieldRecoveryCap:"에너지 보호막 회복 상한",
  EnergyShieldRecoveryRateMod:"에너지 보호막 회복 속도 배율",
  ImpaleAvoidChance:"꿰뚫기 회피 확률",
  InterruptStunAvoidChance:"방해 기절 회피 확률",
  LifeOnBlock:"막기 시 생명력 획득",
  LifeOnSuppress:"주문 억제 시 생명력 획득",
  LifeRecharge:"생명력 재충전",
  LifeRecoveryRateMod:"생명력 회복 속도 배율",
  ManaOnBlock:"막기 시 마나 획득",
  ManaRecoveryRateMod:"마나 회복 속도 배율",
  NetWardRegen:"순 룬 수호 재생",
  ProjectileBlockChance:"투사체 막기 확률",
  SelfStunChance:"자신의 기절 확률",
  ShieldBlockChance:"방패 막기 확률",
  SilenceAvoidChance:"침묵 회피 확률",
  SpellBlockChanceMax:"최대 주문 막기 확률",
  SpellBlockChanceOverCap:"상한 초과 주문 막기 확률",
  SpellProjectileBlockChance:"주문 투사체 막기 확률",
  SpellSuppressionChance:"주문 억제 확률",
  SpellSuppressionChanceOverCap:"상한 초과 주문 억제 확률",
  SpellSuppressionEffect:"주문 억제 효과",
  StunAvoidChance:"기절 회피 확률",
  StunDuration:"기절 지속시간",
  StunThreshold:"기절 한계치",
  TotalNetRegen:"순 재생 합계",
  WardOnBlock:"막기 시 룬 수호 획득",
  EHPSurvivalTime:"유효 생명력 계산상 생존 시간",
  MaxEnergy:'최대 에너지',EnergyPerSecond:'초당 에너지 획득량',SkillTriggerRate:'초당 스킬 발동 횟수',TriggerRateCap:'최대 발동 빈도',
  CombinedDPS:"명중·지속 피해 합계 DPS",
  AverageDamage:"평균 피해",
  TotalMin:"최소 피해",
  TotalMax:"최대 피해",
  ManaCost:"마나 소모량",
  minionDps:"소환수 DPS",
  activeMinionLimit:"활성 소환수 한도",
  LifeLeechRate:"생명력 흡수 속도",
  LifeLeechGainRate:"생명력 흡수 획득 속도",
  EnergyShieldRegen:"에너지 보호막 재생",
  EnergyShieldLeechRate:"에너지 보호막 흡수 속도",
  ManaLeechRate:"마나 흡수 속도",
  Ward:"수호",
  SpellBlockChance:"주문 막기 확률",
  LifeRegenRecovery:"생명력 재생 회복량",
  NetLifeRegen:"순 생명력 재생",
  EnergyShieldRegenRecovery:"에너지 보호막 재생 회복량",
  NetEnergyShieldRegen:"순 에너지 보호막 재생",
  ManaRegenRecovery:"마나 재생 회복량",
  NetManaRegen:"순 마나 재생",
  PhysicalResist:"물리 저항",
  EvadeChance:"회피 확률",
  MeleeEvadeChance:"근접 회피 확률",
  EffectiveBlockChance:"유효 막기 확률",
  EffectiveSpellBlockChance:"유효 주문 막기 확률",
  AttackDodgeChance:"공격 긴급회피 확률",
  SpellDodgeChance:"주문 긴급회피 확률",
  FireResistTotal:"총 화염 저항",
  ColdResistTotal:"총 냉기 저항",
  LightningResistTotal:"총 번개 저항",
  ChaosResistTotal:"총 카오스 저항",
  FireResistOverCap:"상한 초과 화염 저항",
  ColdResistOverCap:"상한 초과 냉기 저항",
  LightningResistOverCap:"상한 초과 번개 저항",
  ChaosResistOverCap:"상한 초과 카오스 저항",
  TotalEHP:"유효 생명력 (EHP)",
  TotalNumberOfHits:"생존 가능한 명중 횟수",
  SecondMinimalMaximumHitTaken:"두 번째로 낮은 최대 피격 한계",
  PhysicalMaximumHitTaken:"최대 물리 피격 한계",
  FireMaximumHitTaken:"최대 화염 피격 한계",
  ColdMaximumHitTaken:"최대 냉기 피격 한계",
  LightningMaximumHitTaken:"최대 번개 피격 한계",
  ChaosMaximumHitTaken:"최대 카오스 피격 한계",
  MovementSpeedMod:"이동 속도 배율",
  EffectiveMovementSpeedMod:"유효 이동 속도 배율",
  EnergyShieldRecharge:"에너지 보호막 재충전",
  Str:"힘",
  Dex:"민첩",
  Int:"지능",
  LifeRecoverable:"회복 가능한 생명력",
  ManaRecoverable:"회복 가능한 마나",
  ManaUnreservedPercent:"미점유 마나 비율",
  LifeUnreservedPercent:"미점유 생명력 비율",
  SpiritUnreservedPercent:"미점유 정신력 비율",
  AverageHit:'평균 적중 피해',AverageBurstDamage:'평균 폭발 피해',
  Speed:'사용 속도',PreEffectiveCritChance:'보정 전 치명타 확률',
  CritChance:'치명타 확률',CritMultiplier:'치명타 피해 배율',
  HitChance:'명중 확률',TotalDot:'총 지속 피해',
  WithBleedDPS:'출혈 포함 DPS',BleedDPS:'출혈 DPS',
  WithIgniteDPS:'점화 포함 DPS',IgniteDPS:'점화 DPS',
  TotalDPS:'전체 DPS',FullDPS:'총 피해 DPS',TotalDotDPS:'지속 피해 DPS',
  Life:'생명력',Mana:'마나',EnergyShield:'에너지 보호막',
  LifeUnreserved:'미점유 생명력',ManaUnreserved:'미점유 마나',
  Spirit:'정신력',SpiritUnreserved:'미점유 정신력',
  Armour:'방어도',Evasion:'회피',BlockChance:'막기 확률',
  FireResist:'화염 저항',ColdResist:'냉기 저항',LightningResist:'번개 저항',
  ChaosResist:'카오스 저항',MovementSpeed:'이동 속도',
  EffectiveHitPool:'유효 생존 피해량',PhysicalDamageReduction:'물리 피해 감소',
  EnduranceCharges:'인내 충전 수',EnduranceChargesMax:'최대 인내 충전 수',
  FrenzyCharges:'격분 충전 수',FrenzyChargesMax:'최대 격분 충전 수',
  PowerCharges:'권능 충전 수',PowerChargesMax:'최대 권능 충전 수',
  CastSpeed:'시전 속도',AttackSpeed:'공격 속도',
  TotalMinionDPS:'소환수 총 DPS',TotalDamage:'총 피해',
  PhysicalDPS:'물리 DPS',ElementalDPS:'원소 DPS',
  FireDPS:'화염 DPS',ColdDPS:'냉기 DPS',LightningDPS:'번개 DPS',
  ChaosDPS:'카오스 DPS',PoisonDPS:'중독 DPS',WithPoisonDPS:'중독 포함 DPS',
  Duration:'지속시간',Cooldown:'재사용 대기시간',
  Accuracy:'정확도',CritEffect:'치명타 피해 효과',
  Strength:'힘',Dexterity:'민첩',Intelligence:'지능',
  LifeRegen:'생명력 재생',ManaRegen:'마나 재생',
  LifeRegenRate:'생명력 재생 속도',ManaRegenRate:'마나 재생 속도',
  BleedChance:'출혈 확률',IgniteChance:'점화 확률',
  ShockChance:'감전 확률',FreezeChance:'동결 확률'
};
const groupNames={Mapping:'맵핑',Boss:'보스',Leveling:'레벨링',
  Endgame:'엔드게임',Clear:'사냥',Speed:'속도',Gear:'장비',Default:'기본'};
const tokenMap={
  With:'포함',Total:'총',Average:'평균',Burst:'폭발',Damage:'피해',
  Hit:'적중',Crit:'치명타',Critical:'치명타',Chance:'확률',
  Multiplier:'배율',Pre:'전',Effective:'유효',Speed:'속도',
  Fire:'화염',Cold:'냉기',Lightning:'번개',Chaos:'카오스',
  Physical:'물리',Spell:'주문',Attack:'공격',
  Bleed:'출혈',Ignite:'점화',Poison:'중독',DoT:'지속 피해',
  Max:'최대',Min:'최소',Minion:'소환수',Charges:'충전',
  Power:'권능',Endurance:'인내',Frenzy:'격분',
  Mana:'마나',Life:'생명력',Energy:'에너지',Shield:'보호막',
  Armour:'방어도',Evasion:'회피',Reduction:'감소',
  Recovery:'회복',Rate:'속도',Regen:'재생',Pool:'생존 피해량',
  DPS:'DPS',Level:'레벨',Chance:'확률',Block:'막기',
  Resist:'저항',Duration:'지속시간',HitChance:'명중 확률'
};
const exact=(dict,key)=>dict?.[key] || '';

export function localizePobName(name, language='ko', dictionaries={}) {
  if(language!=='ko' || !name) return String(name||'');
  const source=String(name).trim();
  return exact(dictionaries.gems,source) ||
    exact(dictionaries.uniques,source) ||
    exact(dictionaries.items,source) ||
    exact(dictionaries.ui,source) ||
    groupNames[source] || source;
}
/** Generated rare names are not fixed unique item names; compose from verified
 * game-source affix terms only when every part has a Korean counterpart.
 * The result is explicitly labelled approximate in the UI.
 */
export function localizePobRareName(name,language='ko',dict={}) {
  const original=String(name||'');
  const exact=localizePobName(original,language,dict);
  if(language!=='ko'||exact!==original)return {name:exact,approximate:false};
  const tokens=original.trim().split(/\s+/);
  if(tokens.length<2 || tokens.length>3 ||
    !tokens.every(token=>typeof dict.tags?.[token]==='string'))
    return {name:original,approximate:false};
  return {name:tokens.map(token=>dict.tags[token]).join(' '),approximate:true};
}
export function localizePobSlot(name, language='ko') {
  if(language!=='ko') return name || '';
  const slot=String(name || '').trim();
  const pattern=/^(Weapon|Weapon Swap|Offhand|Off Hand)\s*(\d+)$/i.exec(slot);
  if(pattern) return pattern[1].toLowerCase()==='weapon swap'
    ? '교체 무기 '+pattern[2] :
      (pattern[1].toLowerCase()==='weapon' ? '무기 ' : '보조 장비 ')+pattern[2];
  const slots={
    'Weapon 1':'무기 1','Weapon 2':'무기 2','Weapon 1 Swap':'교체 무기 1',
    'Weapon 2 Swap':'교체 무기 2','Helmet':'투구','Helm':'투구',
    'Body Armour':'갑옷','Body Armor':'갑옷','Gloves':'장갑',
    'Boots':'장화','Amulet':'목걸이','Ring 1':'반지 1',
    'Ring 2':'반지 2','Belt':'허리띠','Flask 1':'플라스크 1',
    'Flask 2':'플라스크 2','Charm 1':'호신부 1',
    'Charm 2':'호신부 2','Charm 3':'호신부 3',
    'Quiver':'화살통','Offhand':'보조 장비','Off Hand':'보조 장비',
    'Weapon Swap 1':'교체 무기 1','Weapon Swap 2':'교체 무기 2',
    'Left Ring':'왼쪽 반지','Right Ring':'오른쪽 반지',
    'Jewel':'주얼'
  };
  return slots[slot] || slot;
}
// CalcOffence.lua builds these keys from a damage type or ailment + suffix.
const offencePrefixes={"Physical":"물리","Fire":"화염","Cold":"냉기","Lightning":"번개","Chaos":"카오스","Bleed":"출혈","Ignite":"점화","Poison":"중독","Freeze":"동결","Shock":"감전","Chill":"냉각","Electrocute":"감전사"};
const offenceSuffixes={"BuildupAvg":"평균 축적량","Chance":"확률","ChanceOnCrit":"치명타 시 확률","ChanceOnHit":"명중 시 확률","ChancePerHit":"명중당 확률","CritAverage":"평균 치명타 피해","CritMax":"최대 치명타 피해","CritMin":"최소 치명타 피해","DPS":"DPS","Damage":"피해","Dot":"지속 피해","DotEffMult":"유효 지속 피해 배율","Duration":"지속시간","EffMult":"유효 배율","EffectMod":"효과 배율","HitAverage":"평균 명중 피해","MagnitudeEffect":"강도 효과","Max":"최댓값","Min":"최솟값","Resist":"저항","RollAverage":"평균 굴림","StackPotential":"예상 중첩 수","StackPotentialPercent":"예상 중첩 비율","StacksMax":"최대 중첩 수","StoredCombinedAvg":"저장된 합산 평균 피해","StoredCritAvg":"저장된 평균 치명타 피해","StoredCritMax":"저장된 최대 치명타 피해","StoredCritMin":"저장된 최소 치명타 피해","StoredHitAvg":"저장된 평균 명중 피해","StoredHitMax":"저장된 최대 명중 피해","StoredHitMin":"저장된 최소 명중 피해","SummedMaxBase":"합산 최대 기본 피해","SummedMinBase":"합산 최소 기본 피해","UnmitigatedDamage":"경감 전 피해"};
// CalcDefence.lua constructs these exact suffixes from damageType/resource.
const defenceMetricDamage={"Aegis":"보호막 흡수량","AegisDisplay":"보호막 표시값","AfterReductionTakenHitMulti":"피해 감소 후 받는 명중 피해 배율","AttackTakenHitMult":"받는 공격 명중 피해 배율","BaseTakenHitMult":"받는 기본 명중 피해 배율","DamageReduction":"피해 감소","DamageReductionMax":"최대 피해 감소","DotEHP":"지속 피해 유효 생명력 (EHP)","EffectiveAppliedArmour":"유효 적용 방어도","EnemyDamage":"적 피해","EnemyDamageMult":"적 피해 배율","EnemyDegen":"적이 주는 지속 손실","EnemyOverwhelm":"적 피해 감소 무시","EnemyPen":"적 저항 관통","EnergyShieldBypass":"에너지 보호막 우회","GuardAbsorb":"방호 흡수량","GuardAbsorbRate":"방호 흡수 비율","ManaEffectiveLife":"마나 방어 반영 유효 생명력","MaximumHitTaken":"최대 피격 피해 한계","MindOverMatter":"마나로 받는 피해 비율","MoMHitPool":"마나 방어 반영 명중 피해 자원","RecoupableDamageTaken":"회생 가능한 받은 피해","ResistOverTime":"지속 피해 저항","ResistTakenHitMulti":"저항 적용 후 받는 명중 피해 배율","ResistWhenHit":"피격 시 저항","SpellTakenHitMult":"받는 주문 명중 피해 배율","TakenDamage":"받는 피해","TakenDotMult":"받는 지속 피해 배율","TakenHit":"받는 명중 피해","TakenHitMult":"받는 명중 피해 배율","TakenReflect":"받는 반사 피해","TakenReflectMult":"받는 반사 피해 배율","TotalHitPool":"총 명중 피해 자원","TotalPool":"총 피해 자원","takenFlat":"받는 피해 고정 보정량"};
const defenceMetricResource={"BuildDegen":"빌드 자체 지속 손실","Degen":"지속 손실","Recoup":"회생 비율","RecoupRecoveryAvg":"평균 회생 회복량","RecoupRecoveryMax":"최대 회생 회복량","Recovery":"회복량","RecoveryRateMod":"회복 속도 배율","Regen":"재생","RegenInc":"재생 증가","RegenPercent":"재생 비율","RegenRecovery":"재생 회복량"};
const defenceMetricGroups=[{prefixes:{Physical:'물리',Fire:'화염',Cold:'냉기',Lightning:'번개',Chaos:'카오스'},suffixes:defenceMetricDamage},{prefixes:{Life:'생명력',Mana:'마나',EnergyShield:'에너지 보호막',Ward:'룬 수호'},suffixes:defenceMetricResource}];
const metricNamespaces={MainHand:'주무기',OffHand:'보조무기',Minion:'소환수'};
export function localizePobMetric(name,language='ko',dict={}) {
  if(language!=='ko') return String(name);
  if(Object.hasOwn(metricKeys,name))return metricKeys[name];
  const namespace=/^(MainHand|OffHand|Minion)\.(.+)$/.exec(String(name));
  if(namespace)return metricNamespaces[namespace[1]]+' · '+localizePobMetric(namespace[2],language,dict);
  for(const [prefix,label] of Object.entries(offencePrefixes)){
    if(String(name).startsWith(prefix)){
      const suffix=String(name).slice(prefix.length);
      if(Object.hasOwn(offenceSuffixes,suffix))return label+' '+offenceSuffixes[suffix];
    }
  }
  for(const group of defenceMetricGroups)for(const [prefix,label] of Object.entries(group.prefixes)){
    if(String(name).startsWith(prefix)){
      const suffix=String(name).slice(prefix.length);
      if(Object.hasOwn(group.suffixes,suffix))return label+' '+group.suffixes[suffix];
    }
  }
  const spaced=String(name).replace(/([a-z0-9])([A-Z])/g,'$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g,'$1 $2');
  const known=exact(dict.ui,spaced)||exact(dict.ui,spaced+':')?.replace(/:$/,'');
  if(known) return known;
  const tokens=spaced.split(/\s+/);
  // Only construct a Korean label when *every* token has an established
  // meaning. Otherwise keep the exact original technical metric key.
  if(tokens.every(token=>tokenMap[token]))return tokens.map(token=>tokenMap[token]).join(' ');
  return String(name);
}
/**
 * Round *displayed* PoB snapshot decimals to two places. Preserve the stored
 * value; never feed rounded values into allocation or calculation logic.
 * Decimal-string rounding avoids binary Number.toFixed() artifacts (1.005)
 * and avoids losing precision for large integer components.
 */
export function formatPobValue(value,language='ko') {
  const source=String(value??'');
  if(!/^[+-]?\d+(?:\.\d+)?$/.test(source))return source;
  const sign=/^[+-]/.test(source)?source[0]:'';
  const [integer,fraction]=(sign?source.slice(1):source).split('.');
  if(fraction===undefined)
    return language==='ko' ? source.replace(/\B(?=(\d{3})+(?!\d))/g,',') : source;
  let whole=integer;
  let cents=Number((fraction+'00').slice(0,2));
  if(fraction.length>2 && fraction[2]>='5') cents++;
  if(cents===100) {whole=(BigInt(whole)+1n).toString();cents=0;}
  const decimal=String(cents).padStart(2,'0');
  const prefix=whole==='0' && cents===0 && sign==='-'?'':sign;
  const grouped=language==='ko'?whole.replace(/\B(?=(\d{3})+(?!\d))/g,','):whole;
  return prefix+grouped+'.'+decimal;
}
const modPhrases=Object.keys(fields).sort((a,b)=>b.length-a.length);
function translateEffectTarget(s,dict) {
  const target=s.trim();
  if(fields[target])return fields[target];
  if(exact(dict.ui,target))return dict.ui[target];
  return '';
}
function applyNumericTemplates(line,dict) {
  const types={physical:'물리',lightning:'번개',cold:'냉기',fire:'화염',chaos:'카오스',elemental:'원소','non-chaos':'비카오스'};
  const gain=/^Gain (\d+(?:\.\d+)?)% of (?:(Physical|Lightning|Cold|Fire|Chaos|Elemental|Non-Chaos) )?Damage as Extra (Physical|Lightning|Cold|Fire|Chaos) Damage$/i.exec(line);
  if(gain)return (gain[2]?types[gain[2].toLowerCase()]+' ':'')+'피해의 '+gain[1]+'%를 추가 '+types[gain[3].toLowerCase()]+' 피해로 획득';
  const conv=/^(\d+(?:\.\d+)?)% of (Physical|Lightning|Cold|Fire|Chaos|Elemental|Non-Chaos) Damage Converted to (Physical|Lightning|Cold|Fire|Chaos) Damage$/i.exec(line);
  if(conv)return types[conv[2].toLowerCase()]+' 피해의 '+conv[1]+'%를 '+types[conv[3].toLowerCase()]+' 피해로 전환';
  let m;
  const v=String.raw`([+-]?\d+(?:\.\d+)?)`;
  m=new RegExp('^\\+'+v+' to maximum (Life|Mana|Energy Shield)$','i').exec(line);
  if(m)return '최대 '+translateEffectTarget(m[2],dict)+' +'+m[1];
  m=new RegExp('^\\+'+v+' to (Fire|Cold|Lightning|Chaos) Resistance$','i').exec(line);
  if(m)return translateEffectTarget(m[2]+' Resistance',dict)+' +'+m[1];
  m=new RegExp('^\\+'+v+'% to (Fire|Cold|Lightning|Chaos) Resistance$','i').exec(line);
  if(m)return translateEffectTarget(m[2]+' Resistance',dict)+' +'+m[1]+'%';
  m=new RegExp('^\\+'+v+'% to (all Elemental Resistances|All Elemental Resistances)$','i').exec(line);
  if(m)return '모든 원소 저항 +'+m[1]+'%';
  m=new RegExp('^\\+'+v+' to (Strength|Dexterity|Intelligence|all Attributes)$','i').exec(line);
  if(m)return (fields[m[2]]||'모든 능력치')+' +'+m[1];
  m=new RegExp('^'+v+'% (increased|reduced) (.+)$','i').exec(line);
  if(m){const target=translateEffectTarget(m[3],dict);
    if(target)return target+' '+m[1]+'% '+(m[2].toLowerCase()==='increased'?'증가':'감소');
  }
  m=new RegExp('^\\+'+v+'% to (.+)$','i').exec(line);
  if(m){const target=translateEffectTarget(m[2],dict);
    if(target)return target+' +'+m[1]+'%';
  }
  m=new RegExp('^\\+'+v+' to (.+)$','i').exec(line);
  if(m){const target=translateEffectTarget(m[2],dict);
    if(target)return target+' +'+m[1];
  }
  m=new RegExp('^Adds '+v+' to '+v+' (Physical|Fire|Cold|Lightning|Chaos) Damage$','i').exec(line);
  if(m)return translateEffectTarget(m[3]+' Damage',dict)+' '+m[1]+'~'+m[2]+' 추가';
  m=new RegExp('^'+v+'% increased (.+) and (.+)$','i').exec(line);
  if(m){const x=translateEffectTarget(m[2],dict),y=translateEffectTarget(m[3],dict);
    if(x&&y)return x+' 및 '+y+' '+m[1]+'% 증가';
  }
  return '';
}
export function localizePobItemLine(value,language='ko',dict={}) {
  const line=String(value||'').trim();
  if(language!=='ko'||!line)return line;
  if(/^[-─]{3,}$/.test(line))return '────────';
  let m=/^Rarity:\s*(\w+)$/i.exec(line);
  if(m)return '등급: '+(rarities[m[1].toUpperCase()]||m[1]);
  m=/^([^:]+):\s*(.*)$/.exec(line);
  if(m && (fields[m[1]] || exact(dict.ui,m[1])))
    return (fields[m[1]]||dict.ui[m[1]])+': '+m[2];
  if(/^(Corrupted|Mirrored|Unidentified)$/i.test(line))
    return fields[line]||line;
  const exactName=localizePobName(line,'ko',dict);
  if(exactName!==line)return exactName;
  return applyNumericTemplates(line,dict)||line;
}
export function localizePobItemText(raw,language='ko',dict={}) {
  if(language!=='ko')return String(raw||'');
  // PoB exports normally contain real newlines; some embedded item texts
  // contain literal backslash-n escapes. Handle both, display-only.
  const lines=String(raw||'').replace(/\\n/g,'\n').split(/\r?\n/);
  // Only the first item name below the rarity line is a generated rare name.
  // The following base type and modifiers retain their own exact lookup rules.
  const rarity= /^Rarity:\s*RARE\b/i.test(lines[0]?.trim()||'');
  const nameIndex=rarity?lines.findIndex((line,i)=>i>0 && !!line.trim() && !/^[-─]{3,}$/.test(line.trim())):-1;
  return lines.map((line,i)=>nameIndex===i
    ? localizePobRareName(line.trim(),language,dict).name
    : localizePobItemLine(line,language,dict)).join('\n');
}
export function localizePobGem(gem,language='ko',dict={}) {
  const name=localizePobName(gem.name,language,dict);
  return (gem.enabled?'':(language==='ko'?'[비활성] ':'[OFF] '))+
    name+(gem.level?' '+(language==='ko'?'레벨 ':'Lv ')+gem.level:'')+
    (gem.quality?' '+(language==='ko'?'퀄리티 ':'Q ')+gem.quality:'');
}

/** Calculated metric labels: known bridge outputs have explicit Korean labels.
 * Unknown future metrics remain inspectable via their original title in the UI. */
export function localizeCalculatedMetric(key,language='ko',dict={}){
  const label=localizePobMetric(key,language,dict);
  return language==='ko'&&!/[가-힣]/.test(label)?'기타 능력치 ('+key+')':label;
}


// Exact labels from PoB CalcBreakdown / CalcBreakdownControl, not new formulas.
const breakdownLabels={
  // Exact calculation descriptions observed in CI #172.
  "Maximum of:":"다음 중 최댓값:",
  "from health pools, via damage reductions, to the max hit:":"생존 자원과 피해 감소를 반영한 최대 피격 피해:",
  "Such a hit would drain the following resources:":"해당 명중은 다음 자원을 소모합니다:",
  "This part of the hit drains the following resources:":"이 명중 피해 부분은 다음 자원을 소모합니다:",
  "Pool":"자원",
  "Multi":"배율",
  "DoT Multiplier:":"지속 피해 배율:",
  "modifiers to enemy damage":"적 피해 보정",
  "enemy crit effect":"적 치명타 효과",
  "used pool":"사용된 자원",
  "chance for block to fail":"막기 실패 확률",
  "of damage taken from an Average hit":"평균 명중으로 받는 피해 비율",
  "chance to be hit by an Average hit":"평균 명중에 피격될 확률",
  "portion of damage from non-crits":"비치명타 피해 비중",
  "portion of damage from crits":"치명타 피해 비중",
  "can be overridden in the Configuration tab":"설정 탭에서 변경 가능",
  "total average number of hits you can take":"감당 가능한 총 평균 명중 횟수",
  "total time it would take to die":"사망까지 걸리는 총 시간",
  "effective movement speed modifier":"유효 이동 속도 보정",
  "frost shield limit":"서리 방패 한도",
  "portion taken from frost shield":"서리 방패에서 소모되는 비율",
  "portion taken from life and energy shield":"생명력과 에너지 보호막에서 소모되는 비율",
  "level from gem":"젬에서 얻는 레벨",
  "quality from gem":"젬에서 얻는 퀄리티",
  "source damage from non-crits":"비치명타 원천 피해",
  "source damage from crits":"치명타 원천 피해",
  "Total base DPS per Ignite:":"점화당 총 기본 DPS:",
  "Average DPS for all Ignites:":"모든 점화의 평균 DPS:",
  "DPS Range:":"DPS 범위:",
  "Average Roll:":"평균 굴림:",
  "base mana cost":"기본 마나 소모량",
  "cast speed":"시전 속도",
  "Minimum Movement Speed while using this skill":"이 스킬 사용 중 최소 이동 속도",
  "(This is the lowest movement speed you will reach while using this skill,":"(이 스킬 사용 중 도달하는 가장 낮은 이동 속도로,",
  "subject to acceleration and deceleration)":"가속 및 감속의 영향을 받습니다)",
  "movement speed penalty from using skill":"스킬 사용에 따른 이동 속도 페널티",
  "increased/reduced penalty":"페널티 증가/감소",
  "more/less penalty":"페널티 증폭/감폭",
  "movement speed penalty":"이동 속도 페널티",
  "100 - movement speed penalty":"100 - 이동 속도 페널티",
  "movement speed while casting":"시전 중 이동 속도",
  "Rage Regeneration:":"격노 재생:",
  "Int":"지능",
  "stun multiplier":"기절 배율",
  "effective enemy stun damage":"적의 유효 기절 피해",
  "stun threshold":"기절 한계치",
  "base from Life":"생명력 기반 기본값",
  "cast rate":"초당 시전 횟수",
  "total damage you can take":"감당 가능한 총 피해",
  "Number of mitigated hits":"경감 적용 명중 횟수",
  "Chance to even be hit":"피격될 확률",
  "portion taken from life":"생명력에서 소모되는 비율",
  "Total damage from the enemy":"적의 총 피해",
  "Crit":"치명타",
  "NOTE: Having any energy shield when the hit occurs grants 50% chance to avoid stun.":"참고: 피격 시 에너지 보호막이 조금이라도 있으면 기절 회피 확률 50%를 얻습니다.",
  "POB only applies this modifier when ES > Total incoming damage.":"계산 엔진은 에너지 보호막 > 들어오는 총 피해인 경우에만 이 보정을 적용합니다.",
  "This is the average roll of an ailment affecting the enemy if you are constantly attacking":"계속 공격할 때 적에게 적용되는 상태 이상의 평균 굴림입니다.",
  "Uses a weighted average formula when stack potential is over 100%":"예상 중첩 비율이 100%를 초과하면 가중 평균 공식을 사용합니다.",
  "The percentage of your max stacks that are applied on average if you are attacking constantly":"계속 공격할 때 평균적으로 적용되는 최대 중첩 대비 비율입니다.",
  "min combined sources + (max combined sources - min combined sources) * average roll":"최소 합산 원천 피해 + (최대 합산 원천 피해 - 최소 합산 원천 피해) * 평균 굴림",
  "hit time override":"명중 간격 덮어쓰기",
  "attack time":"공격 시간",
  "cast time":"시전 시간",
  "channel time multiplier":"집중 유지 시간 배율",
  "hit time + cooldown":"명중 간격 + 재사용 대기시간",
  "hit time":"명중 간격",
  "Critical Weakness":"치명타 약화",
  "crit chance":"치명타 확률",
  "chance to hit":"명중 확률",
  "critical cull override":"치명타 마무리 타격 덮어쓰기",
  "damage from weapon":"무기 피해",
  "damage from skill":"스킬 피해",
  "added damage":"추가 피해",
  "added damage multiplier":"추가 피해 배율",
  "base damage multiplier":"기본 피해 배율",
  "damage converted from other damage types":"다른 피해 유형에서 전환된 피해",
  "damage gained from other damage types":"다른 피해 유형에서 추가 획득한 피해",
  "total damage":"총 피해",
  "average from non-crits":"비치명타 평균 피해",
  "average from crits":"치명타 평균 피해",
  "damage from non-crits":"비치명타 피해 기여분",
  "damage from crits":"치명타 피해 기여분",
  "average hit":"평균 명중 피해",
  "number of repeats":"반복 횟수",
  "repeat penalty":"반복 페널티",
  "repeat damage total":"반복 피해 합계",
  "first hit":"첫 명중",
  "number of hits":"명중 횟수",
  "total burst damage":"연속 공격 피해 합계",
  "average pvp hit":"PvP 평균 명중 피해",
  "average":"평균",
  "skill hits with both weapons at once":"두 무기로 동시에 명중",
  "skill hits once with each weapon":"각 무기로 한 번씩 명중",
  "skill alternates weapons":"무기를 번갈아 사용",
  "chance from non-crits":"비치명타 확률 기여분",
  "chance from crits":"치명타 확률 기여분",
  "source damage":"원인 피해",
  "ailment stacks config override":"설정에서 지정한 상태 이상 중첩 수",
  "chance to apply":"적용 확률",
  "DPS multiplier for this skill":"해당 스킬의 DPS 배율",
  "max number of stacks":"최대 중첩 수",
  "ailment magnitude effect":"상태 이상 강도 효과",
  "ailment effect modifier":"상태 이상 효과 배율",
  "avg ailment stacks":"평균 상태 이상 중첩 수",
  "effective DPS modifier from enemy debuffs":"적 디버프에 의한 유효 DPS 배율",
  "Uncapped raw ailment DPS":"상한 적용 전 상태 이상 원본 DPS",
  "Capped ailment DPS":"상한 적용 후 상태 이상 DPS",
  "ailment DPS Range":"상태 이상 DPS 범위",
  "Uncapped ailment DPS Range":"상한 적용 전 상태 이상 DPS 범위",
  "Capped ailment DPS Range":"상한 적용 후 상태 이상 DPS 범위",
  "DPS of all stacks":"모든 중첩의 DPS",
  "ailment duration":"상태 이상 지속시간",
  "duration modifier":"지속시간 배율",
  "burn rate modifier":"연소 속도 배율",
  "debuff expires slower/faster":"디버프 만료 속도 감소/증가",
  "Ailment Threshold":"상태 이상 한계치",
  "base duration":"기본 지속시간",
  "increased/reduced duration":"지속시간 증가/감소",
  "more/less duration":"지속시간 증폭/감폭",
  "increased/reduced stun duration":"기절 지속시간 증가/감소",
  "more/less stun duration":"기절 지속시간 증폭/감폭",
  "chance to double stun duration":"기절 지속시간 두 배 확률",
  "increased/reduced enemy stun recovery":"적 기절 회복 속도 증가/감소",
  "enemy action speed":"적 행동 속도",
  "increased effectiveness":"효과 증가",
  "stored damage":"저장 피해",
  "impale chance":"꿰뚫기 확률",
  "impale enemy physical damage reduction":"꿰뚫기 계산의 적 물리 피해 감소",
  "impale enemy damage taken":"꿰뚫기 계산의 적 받는 피해",
  "impale damage multiplier":"꿰뚫기 피해 배율",
  "Resulting ailment effect":"최종 상태 이상 효과",
  "note that for effects that care about duration this is ignored":"지속시간 자체를 참조하는 효과에는 이 보정을 적용하지 않음",
  "Over-Time Leech:":"시간에 따른 흡수:",
  "Instant Leech Rate:":"즉시 흡수 속도:",
  "Recharge rate:":"재충전 속도:",
  "Effective Recharge rate:":"유효 재충전 속도:",
  "degen":"지속 손실",
  "recovery":"회복",
  "overflow recovery":"초과 회복",
  "Excess recovery applied to Energy Shield":"초과 회복을 에너지 보호막에 적용",
  "regeneration rate modifier":"재생 속도 배율",
  "recovery rate modifier":"회복 속도 배율",
  "Total damage taken from the enemy after taken as":"받는 피해 유형 변환 후 적에게 받는 총 피해",
  "Total damage taken after mitigation":"피해 경감 후 받는 총 피해",
  "total incoming damage":"받는 총 피해",
  "Negative resistance unaffected by penetration":"음수 저항은 관통의 영향을 받지 않음",
  "Penetration cannot bring resistances below 0":"관통으로 저항을 0 미만으로 낮출 수 없음",
  "increased duration":"지속시간 증가",
  "increased/reduced recovery":"회복 속도 증가/감소",
  "increased/reduced block recovery":"막기 회복 속도 증가/감소",
  "rounded up to nearest server tick":"서버 틱 단위 올림",
  "block effect":"막기 효과",
  "chance for evasion to fail":"회피 실패 확률",
  "total damage taken during ehp calcs":"EHP 계산 중 받은 총 피해",
  "total elemental damage taken during ehp calcs":"EHP 계산 중 받은 총 원소 피해",
  "percent of damage recouped":"받은 피해 중 회생 비율",
  "total damage recoup amount":"받은 피해 회생 총량",
  "total damage mitigated pseudo recoup amount":"피해 경감 기반 유사 회생 총량",
  "Maximum hit damage breakdown":"최대 피격 피해 계산 내역",
  "Maximum hit is calculated in reverse -":"최대 피격 피해는 역산하여 계산 -",
  "modifiers to damage taken":"받는 피해 보정값",
  "total life regen":"총 생명력 재생",
  "total mana regen":"총 마나 재생",
  "total runic ward regen":"총 룬 수호 재생",
  "total energy shield regen":"총 에너지 보호막 재생",
  "average life recoup":"평균 생명력 회생",
  "average mana recoup":"평균 마나 회생",
  "average energy shield recoup":"평균 에너지 보호막 회생",
  "Base Damage":"기본 피해",
  "Damage taken multi":"받는 피해 배율",
  "ES takes double damage from chaos":"에너지 보호막은 카오스 피해를 두 배로 받음",
  "Gain no inherent bonus from Strength":"힘의 기본 보너스 획득 불가",
  "Gain no inherent bonus from Dexterity":"민첩의 기본 보너스 획득 불가",
  "Gain no inherent bonus from Intelligence":"지능의 기본 보너스 획득 불가",
  'Base':'기본값','Inc/red':'증가/감소','More/less':'증폭/감폭','Total':'합계',
  'Source':'출처','Source Name':'출처 명칭','Name':'명칭','Value':'값','Stat':'능력치',
  'Skill':'스킬','Skill types':'스킬 유형','Notes':'비고','Count':'개수',
  'Reservation':'점유','Efficiency':'효율','Efficiency More/less':'효율 증폭/감폭',
  'MCM':'소모량 배율 (MCM)','From':'변환 전 피해 유형','Converted Damage':'변환된 피해',
  'Conversion':'변환','Damage Type':'피해 유형','Hit Dmg':'명중 피해','Crit Dmg':'치명타 피해',
  'Hit Share':'명중 피해 비중','Leechable Dmg':'흡수 가능한 피해','Leech %':'흡수 비율',
  'Base Leech':'기본 흡수량','base':'기본값','increased/reduced':'증가/감소',
  'more/less':'증폭/감폭','multiplier':'배율','rate modifier':'속도 보정',
  'base damage per second':'기본 초당 피해','effective DPS modifier':'유효 DPS 배율',
  'aura effect modifier':'오라 효과 배율','base radius':'기본 반경',
  'square root of area of effect modifier':'효과 범위 배율의 제곱근',
  'final radius modifier':'최종 반경 배율','physical damage reduction':'물리 피해 감소',
  'resistance':'저항','penetration':'관통','resistance ignored':'저항 무시',
  'negative resistance unaffected by penetration':'음수 저항은 관통의 영향을 받지 않음',
  'increased/reduced damage taken':'받는 피해 증가/감소','more/less damage taken':'받는 피해 증폭/감폭',
  'DPS reported assuming Self-Cast':'직접 시전하는 것으로 가정한 DPS입니다.','No Cast on Critical Triggering Skill Found':'치명타 시 발동을 유발할 스킬이 없습니다.','No Cast on Elemental Ailment Triggering Skill Found':'원소 상태 이상 시 발동을 유발할 스킬이 없습니다.','Effective resistance:':'유효 저항:','Effective DPS modifier:':'유효 DPS 배율:',
  'Contribution from Non-crits:':'비치명타 기여분:','Contribution from Crits:':'치명타 기여분:',
  'Effective DoT Multiplier:':'유효 지속 피해 배율:',
  'dot multiplier for non-crits':'비치명타 지속 피해 배율','dot multiplier for crits':'치명타 지속 피해 배율',
  'portion of instances created by non-crits':'비치명타로 생성된 인스턴스 비율',
  'portion of instances created by crits':'치명타로 생성된 인스턴스 비율',
  'non-inverted hit after penetration':'관통 적용 후 비반전 명중',
  'inverted hit after penetration':'관통 적용 후 반전 명중',
  'expected roll':'기댓값 굴림','min + (max - min) x expected roll':'최소 + (최대 - 최소) x 기댓값 굴림',
  'per second':'초당','Physical':'물리','Fire':'화염','Cold':'냉기','Lightning':'번개','Chaos':'카오스',
  'maximum Energy':'최대 에너지','Energy per trigger':'발동당 에너지','Energy per second':'초당 에너지',
  'increased Energy gained':'에너지 획득량 증가','trigger rate cap':'발동 빈도 상한',
  'base cooldown of triggered skill':'발동 스킬의 기본 재사용 대기시간',
  'flat added cooldown':'추가 재사용 대기시간','seconds to cooldown, minimum 0.1s':'재사용 대기시간 가산(최소 0.1초)',
  'increased/reduced cooldown recovery':'재사용 대기시간 회복 속도 증가/감소',
  'final cooldown of triggered skill':'발동 스킬의 최종 재사용 대기시간',
  'adjusted for server tick rate':'서버 틱 기준 보정',
  'cooldown':'재사용 대기시간','cooldown, rounded up to nearest server tick':'재사용 대기시간, 서버 틱 단위 올림',
  'Effective source rate':'유효 발동 원인 빈도','Effective chance to trigger':'유효 발동 확률',
  'Estimated impact of cooldown alignment and trigger chance':'재사용 대기시간 정렬 및 발동 확률의 추정 영향',
  'Base chance':'기본 확률','chance to trigger':'발동 확률','Trigger rate:':'발동 빈도:',
  'Assuming every use kills':'모든 사용이 적 처치로 이어진다고 가정',
  'Assuming every attack kills':'모든 공격이 적 처치로 이어진다고 가정',
  'Assuming cast on every kill/attack/hit':'모든 처치/공격/명중 시 시전한다고 가정',
  'Energy cost of each socketed skill (100 per second of base cast time, 200 per second of added total cast time):':'장착된 각 스킬의 에너지 소모량 (기본 시전시간 1초당 100, 추가 총 시전시간 1초당 200):',
  'Monster Power':'몬스터 위력','Item':'아이템','Tree':'패시브 트리','Global':'전역','MainHand':'주무기','OffHand':'보조무기','Minion':'소환수'
};
// Templates follow the pinned CalcTriggers.lua format strings. Keep numeric
// captures verbatim; unknown event names or messages retain their source text.
const triggerEvents={
  'Critical Hit':'치명타','melee Hit':'근접 명중','Elemental Ailment':'원소 상태 이상',
  'Block':'막기','dodge roll metre':'구르기 이동 거리(m)','Charm Charge':'호신부 충전',
  'Shock':'감전','Ignite':'점화','Freeze':'동결'
};
const triggerEvent=(s)=>triggerEvents[s]||triggerEvents[s.replace(/s$/,'')]||'';
const triggerAnnotation=(label,dict)=>{
  if(Object.hasOwn(breakdownLabels,label))return breakdownLabels[label];
  const skill=s=>localizePobName(s,'ko',dict);
  let m;
  if((m=/^base Energy per (.+?)(?: from (.+))?$/.exec(label))&&triggerEvent(m[1]))
    return triggerEvent(m[1])+'당 기본 에너지'+(m[2]?' · '+skill(m[2]):'');
  if((m=/^Energy per (.+), rounded down to 0\.01$/.exec(label))&&triggerEvent(m[1]))
    return triggerEvent(m[1])+'당 에너지, 0.01 단위 내림';
  if((m=/^(.+) per second$/.exec(label))&&triggerEvent(m[1]))
    return '초당 '+triggerEvent(m[1]);
  if((m=/^average over (.+) inflicted$/.exec(label))&&triggerEvent(m[1]))
    return '발생한 '+triggerEvent(m[1])+'의 평균';
  if((m=/^Energy generated by (.+)$/.exec(label)))return skill(m[1])+'의 에너지 생성 배율';
  if((m=/^Monster Power x unmitigated (.+) damage \/ enemy Ailment Threshold, up to Monster Power$/.exec(label))&&triggerEvent(m[1]))
    return '몬스터 위력 x 감소 적용 전 '+triggerEvent(m[1])+' 피해 / 적 상태 이상 한계치, 최대 몬스터 위력';
  if((m=/^frozen for (\d+(?:\.\d+)?)s, each Freeze adds (\d+)% to the Freeze threshold for (\d+)s, stacking$/.exec(label)))
    return '동결 '+m[1]+'초, 동결마다 한계치 '+m[2]+'% 증가 ('+m[3]+'초, 중첩)';
  if((m=/^(\d+) whole metres of a (\d+(?:\.\d+)?)m roll, (\d+(?:\.\d+)?) rolls per second$/.exec(label)))
    return '구르기 '+m[2]+'m 중 정수 거리 '+m[1]+'m, 초당 구르기 '+m[3]+'회';
  if((m=/^(\d+(?:\.\d+)?)s roll time, 1s \/ sqrt\((\d+(?:\.\d+)?) roll speed x movement speed\) \/ (\d+(?:\.\d+)?) action speed$/.exec(label)))
    return '구르기 시간 '+m[1]+'초, 1초 / sqrt('+m[2]+' 구르기 속도 x 이동 속도) / '+m[3]+' 행동 속도';
  if((m=/^each capped at (\d+(?:\.\d+)?) base Energy, as no more can be stored$/.exec(label)))
    return '저장 한계로 인해 기본 에너지 각각 최대 '+m[1];
  if((m=/^(\d+)% chance to not consume cooldown$/.exec(label)))return '재사용 대기시간 미소모 확률 '+m[1]+'%';
  if((m=/^extra ICDR of (\d+)% would reach next breakpoint$/.exec(label)))return '재사용 대기시간 회복 속도 '+m[1]+'% 추가 시 다음 임계점 도달';
  if((m=/^(average )?(.+?) to reach (\d+) (maximum Energy|Energy per trigger)(?:, (.+))?$/.exec(label))&&triggerEvent(m[2])){
    let tail=m[5]||'';
    if(tail){
      const parts=tail.split(', ').map(part=>{
        const refund=/^(\d+)% chance per skill to refund half of the Energy spent$/.exec(part);
        const consume=/^(\d+)% chance per skill to consume half its cost$/.exec(part);
        return refund?'스킬별 소모 에너지 절반 반환 확률 '+refund[1]+'%':consume?'스킬별 소모량 절반 적용 확률 '+consume[1]+'%':part==='keeping unspent Energy'?'남은 에너지 유지':part;
      });
      tail=', '+parts.join(', ');
    }
    return (m[1]?'평균 ':'')+triggerEvent(m[2])+' · '+breakdownLabels[m[4]]+' '+m[3]+' 도달까지'+tail;
  }
  return label;
};
// Exact CalcDefence.lua formats; never infer units or alter source operands.
const defenceTypes={Physical:'물리',Fire:'화염',Cold:'냉기',Lightning:'번개',Chaos:'카오스',Elemental:'원소'};
const defenceResources={Life:'생명력',Mana:'마나','Energy Shield':'에너지 보호막','Runic Ward':'룬 수호',Ward:'룬 수호'};
function defenceAnnotation(label){
  let m;
  if((m=/^Damage taken as (Physical|Fire|Cold|Lightning|Chaos)$/.exec(label)))return defenceTypes[m[1]]+' 피해로 받음';
  if((m=/^(Physical|Fire|Cold|Lightning|Chaos) Damage(?: (taken))?$/.exec(label)))return (m[2]?'받는 ':'')+defenceTypes[m[1]]+' 피해';
  if((m=/^total (Physical|Fire|Cold|Lightning|Chaos) damage taken during ehp calcs$/.exec(label)))return 'EHP 계산 중 받은 총 '+defenceTypes[m[1]]+' 피해';
  if((m=/^over (\d+) seconds$/.exec(label)))return m[1]+'초 동안';
  if((m=/^(\d+) remaining$/.exec(label)))return m[1]+' 남음';
  return label;
}
function defenceLine(line){
  let m;
  if((m=/^(Armour contributing to reduction|Reduction from Armour|Combined Defence used for reduction|Reduction from combined Defence|Enemy Hit Damage After Resistance|Resistance|Mana through MoM|Life change prevented by Eternal Life): ([-+]?\d+(?:\.\d+)?%?)(.*)$/.exec(line))){
    const labels={'Armour contributing to reduction':'피해 감소에 적용되는 방어도','Reduction from Armour':'방어도에 의한 피해 감소','Combined Defence used for reduction':'피해 감소에 사용되는 방어 능력치 합계','Reduction from combined Defence':'합산 방어 능력치에 의한 피해 감소','Enemy Hit Damage After Resistance':'저항 적용 후 적 명중 피해','Resistance':'저항','Mana through MoM':'정신의 문제(MoM)를 통한 마나','Life change prevented by Eternal Life':'Eternal Life로 방지된 생명력 변화'};
    return labels[m[1]]+': '+m[2]+m[3];
  }
  if((m=/^(\d+)% percent of Armour applies$/.exec(line)))return '방어도의 '+m[1]+'% 적용';
  if((m=/^Base (Physical|Fire|Cold|Lightning|Chaos) Damage Taken: (.+)$/.exec(line)))return '기본 받는 '+defenceTypes[m[1]]+' 피해: '+m[2];
  if((m=/^(Physical|Fire|Cold|Lightning|Chaos) Damage Taken$/.exec(line)))return '받는 '+defenceTypes[m[1]]+' 피해';
  if((m=/^Final (Physical|Fire|Cold|Lightning|Chaos) Damage taken:$/.exec(line)))return '최종 받는 '+defenceTypes[m[1]]+' 피해:';
  if((m=/^(Life|Mana|Energy Shield|Runic Ward|Ward)(: .+| Regeneration:)$/.exec(line)))return defenceResources[m[1]]+(m[2]===' Regeneration:'?' 재생:':m[2]);
  if((m=/^Unaffected by (Life|Mana|Energy Shield|Runic Ward|Ward) Regen$/.exec(line)))return defenceResources[m[1]]+' 재생의 영향을 받지 않음';
  if((m=/^(\d+)% increased (Energy Shield|Armour|Evasion Rating) per (\d+) (Strength|Dexterity|Intelligence)$/.exec(line)))return fields[m[4]]+' '+m[3]+'당 '+fields[m[2]]+' '+m[1]+'% 증가';
  return line;
}
// Source formats from CalcOffence.lua. Preserve the exact number strings.
function offenceAnnotation(label){
  let m;
  if((m=/^([\d.]+)% converted to other damage types$/.exec(label)))return '다른 피해 유형으로 '+m[1]+'% 전환';
  if((m=/^multiplier from ([\d.]+)% chance to deal (double|triple) damage$/.exec(label)))return (m[2]==='double'?'2배':'3배')+' 피해 확률 '+m[1]+'%에 의한 배율';
  if((m=/^1 \+ ([\d.]+) \+ ([\d.]+) multiplier from ([\d.]+)% chance to deal double damage and ([\d.]+)% chance to deal triple damage$/.exec(label)))return '1 + '+m[1]+' + '+m[2]+' 배율: 2배 피해 확률 '+m[3]+'%, 3배 피해 확률 '+m[4]+'%';
  if((m=/^ailment deals ([\d.]+)% per second$/.exec(label)))return '상태 이상 초당 피해 '+m[1]+'%';
  if((m=/^capped at ([\d.]+)%$/.exec(label)))return '상한 '+m[1]+'%';
  if((m=/^minimum: ([\d.]+)s, maximum: ([\d.]+)s$/.exec(label)))return '최소: '+m[1]+'초, 최대: '+m[2]+'초';
  if(label==='Duration / max(Cooldown, Cast Time)')return '지속시간 / max(재사용 대기시간, 시전 시간)';
  if(label==='Duration / Attack Time')return '지속시간 / 공격 시간';
  return label;
}
function offenceLine(line){
  let m;
  if((m=/^Crit is overcapped by ([\d.]+)% \(([\d.]+)% increased Critical Hit Chance\)$/.exec(line)))return '치명타 확률 상한 '+m[1]+'% 초과 (치명타 확률 '+m[2]+'% 증가)';
  if((m=/^Chance on (Non-crit|Crit): ([\d.]+)%$/.exec(line)))return (m[1]==='Crit'?'치명타':'비치명타')+' 시 확률: '+m[2]+'%';
  if((m=/^Portion of total damage: ([\d.]+)%$/.exec(line)))return '총 피해 비중: '+m[1]+'%';
  if((m=/^(Regular Hit|Crit|Average) (Freeze|Shock|Electrocute|Stun) buildup$/.exec(line)))return ({'Regular Hit':'일반 명중',Crit:'치명타',Average:'평균'})[m[1]]+' '+(offencePrefixes[m[2]]||'기절')+' 축적량';
  if((m=/^(Min|Max|Avg|Crit Min|Crit Max|Crit Avg): ([\d.]+)%$/.exec(line)))return ({Min:'최소',Max:'최대',Avg:'평균','Crit Min':'치명타 최소','Crit Max':'치명타 최대','Crit Avg':'치명타 평균'})[m[1]]+': '+m[2]+'%';
  if((m=/^For freeze to apply for the minimum of (0\.3) seconds, target must have no more than ([\d.]+) Ailment Threshold\.$/.exec(line)))return '최소 '+m[1]+'초 동안 동결을 적용하려면 대상의 상태 이상 한계치가 '+m[2]+' 이하여야 합니다.';
  if((m=/^(Freeze|Shock|Chill|Ignite|Poison|Bleed|Electrocute) Effect$/.exec(line)))return offencePrefixes[m[1]]+' 효과';
  return line.replace(/^Effect of Chill:/,'냉각 효과:').replace(/ total damage of all stacks$/,' 모든 중첩의 총 피해').replace(/ min\(hit time, cooldown\)$/,' min(명중 간격, 재사용 대기시간)');
}
export function localizeBreakdownText(value,dict={}){
  const clean=String(value??'').replace(/\^x[0-9a-f]{6}|\^[0-9]/gi,'');
  if(Object.hasOwn(breakdownLabels,clean))return breakdownLabels[clean];
  if(typeof dict.ui?.[clean]==='string'&&dict.ui[clean])return dict.ui[clean];
  // Preserve all numeric expressions and translate only exact known annotations.
  // Handle the whole annotation before inner parentheses, e.g. sqrt(...).
  const wrapped=/^\((.*)\)$/.exec(clean);
  if(wrapped){
    const translated=offenceAnnotation(defenceAnnotation(triggerAnnotation(wrapped[1],dict)));
    if(translated!==wrapped[1])return '('+translated+')';
  }
  let out=clean.replace(/\(([^()]*)\)/g,(whole,label)=>{
    const translated=offenceAnnotation(defenceAnnotation(triggerAnnotation(label,dict)));
    return translated===label?whole:'('+translated+')';
  });
  out=out.replace(/^(\d+(?:\.\d+)?) (Shocks|Ignites|Freezes) per second, (\d+(?:\.\d+)?) base Energy each(?= \(|$)/,(_,rate,event,energy)=>'초당 '+triggerEvent(event)+' '+rate+'회, 각각 기본 에너지 '+energy);
  out=out.replace(/\(Monster Power x (\d+)\)/g,'(몬스터 위력 x $1)');
  out=out.replace(/ per second$/,' 초당').replace(/^Enemy resistance:/,'적 저항:').replace(/^Enemy physical damage reduction:/,'적 물리 피해 감소:');
  // Numeric display annotations only; retain all original operands.
  out=out.replace(/^(Base|Total|Min|Total Pool|Dot Damage Taken modifier|Total Effective Dot Pool|from Default|Non-bypassed Energy Shield|Enemy level|Average enemy accuracy|Enemy poise|Effective Evasion|Approximate (?:melee |projectile |spell |spell projectile )?(?:evade|deflect) chance):/,(whole,key)=>({
    Base:'기본값',Total:'합계',Min:'최소','Total Pool':'총 자원','Dot Damage Taken modifier':'받는 지속 피해 보정','Total Effective Dot Pool':'총 유효 지속 피해 자원','from Default':'기본 설정','Non-bypassed Energy Shield':'우회되지 않는 에너지 보호막','Enemy level':'적 레벨','Average enemy accuracy':'적 평균 정확도','Enemy poise':'적 평정','Effective Evasion':'유효 회피','Approximate evade chance':'추정 회피 확률','Approximate melee evade chance':'추정 근접 회피 확률','Approximate projectile evade chance':'추정 투사체 회피 확률','Approximate spell evade chance':'추정 주문 회피 확률','Approximate spell projectile evade chance':'추정 주문 투사체 회피 확률','Approximate deflect chance':'추정 굴절 확률'
  }[key]||key)+':');
  out=out.replace(/^(\s*=?(?:\s*)[\d.]+) to ([\d.]+)$/,'$1 ~ $2')
    .replace(/([\d.]+)% over ([\d.]+) seconds$/,'$2초에 걸쳐 $1%')
    .replace(/([\d.]+)% as (Physical|Fire|Cold|Lightning|Chaos)$/,(whole,n,type)=>n+'% '+offencePrefixes[type]+' 피해')
    .replace(/([\d.]+) incoming damage$/,'$1 들어오는 피해')
    .replace(/([\d.]+) damage mult$/,'$1 피해 배율')
    .replace(/([\d.]+) Overkill damage$/,'$1 초과 피해')
    .replace(/([\d.]+) Life$/,'$1 생명력')
    .replace(/\(([\d.]+) total\)$/,'(합계 $1)')
    .replace(/^\+ Enemy Pen:/,'+ 적 관통:')
    .replace(/maximum survivable enemy damage$/,'생존 가능한 최대 적 피해')
    .replace(/enemy attack\/cast time$/,'적 공격/시전 시간')
    .replace(/([\d.]+) seconds per attack$/,'공격당 $1초')
    .replace(/([\d.]+)% of Maximum ailment DPS$/,'최대 상태 이상 DPS의 $1%')
    .replace(/^(Regular Hit|Crit|Average) (HeavyStun|Pin) buildup$/,(whole,hit,kind)=>({'Regular Hit':'일반 명중',Crit:'치명타',Average:'평균'}[hit])+' '+(kind==='HeavyStun'?'강한 기절':'고정')+' 축적량');
  // Translate only recognized numeric annotations, retaining the operands.
  out=out.replace(/(\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)(?=\s+\(|$)/g,'$1 ~ $2')
    .replace(/(\d+(?:\.\d+)?) Life(?=\s+\(|$)/g,'$1 생명력')
    .replace(/(\d+(?:\.\d+)?) seconds(?=\s+\(|$)/g,'$1초')
    .replace(/\(([\d.]+)% per second\)/g,'(초당 $1%)')
    .replace(/\((averaging <= [\d.]+ applications)\)/g,(_,label)=>'('+label.replace(/^averaging <= ([\d.]+) applications$/,'평균 적용 횟수 <= $1회')+')')
    .replace(/([\d.]+) casts (?:per second|초당)$/,'초당 시전 $1회')
    .replace(/^If hitting constantly, your average strongest ailment currently achieves ([\d.]+)% of its max damage$/,'계속 명중할 때 가장 강한 상태 이상은 평균적으로 최대 피해의 $1%에 도달합니다.');
  const requirement=/^(.+?) (\d+\/\d+)$/.exec(out);
  if(requirement){
    const gemName=exact(dict.gems,requirement[1]);
    if(gemName)out=gemName+' '+requirement[2];
  }
  return offenceLine(defenceLine(out));
}
export function breakdownArray(value){
  // Lua maps use 1-based keys; JSON arrays use 0-based indexes.
  if(Array.isArray(value))return value.slice();
  if(!value||typeof value!=='object')return [];
  return Object.keys(value).filter(k=>/^[1-9]\d*$/.test(k)).sort((a,b)=>Number(a)-Number(b)).map(k=>value[k]);
}
export function breakdownTables(value){
  if(!value||typeof value!=='object')return [];
  const columns=pairs=>pairs.map(([label,key])=>({label,key}));
  const result=[];
  const add=(label,rows,cols)=>{const entries=breakdownArray(rows);if(entries.length&&cols.length)result.push({label,rows:entries,columns:cols});};
  add(value.label||'계산 내역',value.rowList,breakdownArray(value.colList).filter(c=>c&&typeof c.key==='string'));
  add('점유',value.reservations,columns([['Skill','skillName'],['Base','base'],['MCM','mult'],['More/less','more'],['Inc/red','inc'],['Efficiency','efficiency'],['Efficiency More/less','efficiencyMore'],['Count','count'],['Reservation','total']]));
  add('피해 유형별 계산',value.damageTypes,columns([['From','source'],['Base','base'],['Inc/red','inc'],['More/less','more'],['Converted Damage','convSrc'],['Total','total'],['Conversion','convDst']]));
  add('출처별 계산',value.slots,columns([['Base','base'],['Inc/red','inc'],['More/less','more'],['Total','total'],['Source','source'],['Name','sourceName']]));
  return result;
}


// Audit only the strings actually exposed by MAIN and the readable CALCS
// renderer. Raw XML/JSON, technical keys printed separately, and omitted
// native data are not translation targets. This is a lexical coverage
// diagnostic, not proof of semantic translation quality or game-wide coverage.
const auditTechnicalTokens=new Set(['DPS','EHP','PvP','MAIN','CALCS','MCM','MoM','ES','HP','DoT','ID','NaN','Infinity','x','s','m','ms','min','max','sqrt']);
function auditState(label){
  const words=String(label).replace(/\b\d+(?:\.\d+)?[eE][+-]?\d+\b/g,'').match(/[A-Za-z]+/g)||[];
  const english=words.some(word=>!auditTechnicalTokens.has(word));
  const korean=/[가-힣]/.test(label);
  return english?(korean?'partial':'untranslated'):korean?'translated':'neutral';
}
export function auditCalculationLocalization(raw,details,dict={}){
  function scope(){
    const entries=new Map();
    function add(kind,source,context,translate){
      if(typeof source!=='string'||!source.trim())return;
      const key=kind+'\0'+source;
      const existing=entries.get(key);
      if(existing){existing.occurrences++;return;}
      const label=translate(source);
      entries.set(key,{kind,source,label,context,state:auditState(label),occurrences:1});
    }
    const metric=(key,context)=>add('metric',key,context,s=>localizePobMetric(s,'ko',dict));
    const line=(value,context)=>add('text',value,context,s=>localizeBreakdownText(s,dict));
    const name=(value,context)=>add('name',value,context,s=>localizePobName(s,'ko',dict));
    function finish(){
      const counts={translated:0,partial:0,untranslated:0,neutral:0};
      const missing=[];
      for(const row of entries.values()){
        counts[row.state]++;
        if(row.state==='partial'||row.state==='untranslated')missing.push(row);
      }
      const targets=counts.translated+counts.partial+counts.untranslated;
      return {total:entries.size,targets,...counts,coverage:targets?counts.translated/targets*100:null,missing};
    }
    return {metric,line,name,finish};
  }
  const main=scope(),calcs=scope();
  for(const key of Object.keys({...raw?.values,...raw?.nonFinite}))main.metric(key,'MAIN');
  main.name(raw?.skill?.name,'MAIN skill');
  for(const message of [raw?.skill?.info,raw?.skill?.info2])main.line(message,'MAIN skill');
  for(const socket of breakdownArray(raw?.grantedSockets))main.name(socket.name,'granted socket');
  for(const node of breakdownArray(raw?.conqueredKeystones)){
    main.name(node.originalName,'original keystone');main.name(node.currentName,'conquered keystone');
    for(const stat of breakdownArray(node.stats))main.line(stat,'conquered keystone');
  }
  for(const [key,entry] of Object.entries(details?.entries||{})){
    calcs.metric(key,key);
    for(const value of breakdownArray(entry))calcs.line(value,key);
    for(const table of breakdownTables(entry)){
      calcs.line(table.label,key);
      for(const column of table.columns)calcs.line(column.label||column.key,key);
      for(const row of table.rows)for(const column of table.columns){
        calcs.line(row?.[column.key]??(column.key==='sourceName'?row?.item?.name:undefined),key);
      }
    }
    calcs.line(entry?.footer,key);
  }
  return {main:raw?main.finish():null,calcs:details?calcs.finish():null};
}

const configLabels={conditionKilledRecently:'최근 적을 처치했습니까?',conditionFrozenEnemyRecently:'최근 적을 동결시켰습니까?',conditionChilledEnemyRecently:'최근 적을 냉각시켰습니까?',conditionShatteredEnemyRecently:'최근 적을 산산조각 냈습니까?',conditionShockedEnemyRecently:'최근 적을 감전시켰습니까?',conditionIgnitedEnemyRecently:'최근 적을 점화시켰습니까?',conditionCritRecently:'최근 치명타를 가했습니까?',conditionHitRecently:'최근 명중했습니까?',conditionCastSpellRecently:'최근 주문을 시전했습니까?',conditionUsedSkillRecently:'최근 스킬을 사용했습니까?',conditionFullLife:'항상 최대 생명력 상태입니까?',conditionLowLife:'항상 낮은 생명력 상태입니까?',conditionFullMana:'항상 최대 마나 상태입니까?',conditionStationary:'정지 상태 유지 시간',conditionMoving:'항상 이동 중입니까?',conditionInfusionConsumedRecently:'최근 주입을 소모했습니까?',conditionBlockedRecently:'최근 막았습니까?',conditionDodgeRolledRecently:'최근 구르기를 사용했습니까?',conditionBeenHitRecently:'최근 피격되었습니까?',multiplierKilledRecently:'최근 처치한 적 수'};
export function localizeConfigLabel(key,label){return Object.hasOwn(configLabels,key)?configLabels[key]:String(label??key);}
