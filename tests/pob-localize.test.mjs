import test from 'node:test';
import assert from 'node:assert/strict';
import {localizePobName,localizePobRareName,localizePobSlot,localizePobMetric,localizePobItemLine,
 localizePobItemText,localizePobGem,formatPobValue} from '../assets/pob-localize.js';
const d={gems:{Spark:'전기불꽃','Align Fate':'운명 정렬'},
 items:{'Ancestral Tiara':'선대의 티아라'},
 uniques:{"Runeseeker's Call":'룬 탐구자의 소명'},
 ui:{'Average Hit':'평균 적중','Cast Speed':'시전 속도'},
 tags:{Gloom:'침울한',Salvation:'구원',Rift:'균열',Pith:'핵심'}};
test('exact game-source Korean names never translate an arbitrary rare name',()=>{
 assert.equal(localizePobName('Spark','ko',d),'전기불꽃');
 assert.equal(localizePobName('Ancestral Tiara','ko',d),'선대의 티아라');
 assert.equal(localizePobName("Runeseeker's Call",'ko',d),'룬 탐구자의 소명');
 assert.equal(localizePobName('Gloom Salvation','ko',d),'Gloom Salvation');
 assert.equal(localizePobName('Spark','en',d),'Spark');
});
test('slot labels and calculation labels localize without modifying stat keys',()=>{
 assert.equal(localizePobSlot('Body Armour'),'갑옷');
 assert.equal(localizePobSlot('Weapon 2'),'무기 2');
 assert.equal(localizePobMetric('AverageHit','ko',d),'평균 적중 피해');
 assert.equal(localizePobMetric('WithBleedDPS','ko',d),'출혈 포함 DPS');
 assert.equal(localizePobMetric('EnduranceChargesMax','ko',d),'최대 인내 충전 수');
 assert.equal(localizePobMetric('UnrecognizedStats123','ko',d),'UnrecognizedStats123');
});
test('PoB numeric display rounds to two decimals without changing source',()=>{
  assert.equal(formatPobValue('5025251.53575','ko'),'5,025,251.54');
  assert.equal(formatPobValue('3903543.6036629','ko'),'3,903,543.60');
  assert.equal(formatPobValue('0.77678571428571','ko'),'0.78');
  assert.equal(formatPobValue('1.005','ko'),'1.01');
  assert.equal(formatPobValue('9.999','ko'),'10.00');
  assert.equal(formatPobValue('-0.005','ko'),'-0.01');
  assert.equal(formatPobValue('-0.004','ko'),'0.00');
  assert.equal(formatPobValue('100.4','ko'),'100.40');
  assert.equal(formatPobValue('0','ko'),'0');
  assert.equal(formatPobValue('1234','ko'),'1,234');
  assert.equal(formatPobValue('999999999999999999.999','ko'),'1,000,000,000,000,000,000.00');
  assert.equal(formatPobValue('10e3','ko'),'10e3');
  assert.equal(formatPobValue('5025251.53575','en'),'5025251.54');
  assert.equal(formatPobValue('100.4','en'),'100.40');
});
test('item attributes preserve values, unique identifiers and unknown modifier text',()=>{
 assert.equal(localizePobItemLine('Rarity: RARE'),'등급: 희귀');
 assert.equal(localizePobItemLine('Energy Shield: 521'),'에너지 보호막: 521');
 assert.equal(localizePobItemLine('+54 to maximum Life'),'최대 생명력 +54');
 assert.equal(localizePobItemLine('+18% to Fire Resistance'),'화염 저항 +18%');
 assert.equal(localizePobItemLine('21% increased Cast Speed'),'시전 속도 21% 증가');
 assert.equal(localizePobItemLine('Adds 12 to 45 Fire Damage'),'화염 피해 12~45 추가');
 assert.equal(localizePobItemLine('Unique ID: a1b2c3'),'고유 ID: a1b2c3');
 assert.equal(localizePobItemLine('Some unrecognized special effect'),'Some unrecognized special effect');
 assert.equal(localizePobItemLine('Corrupted'),'타락');
});
test('all original item lines remain present and alternate English is untouched',()=>{
 const s='Rarity: UNIQUE\nRuneseeker\'s Call\nAncestral Tiara\n+54 to maximum Life\nSome unknown line';
 const out=localizePobItemText(s,'ko',d);
 assert.match(out,/등급: 고유/);
 assert.match(out,/룬 탐구자의 소명/);
 assert.match(out,/선대의 티아라/);
 assert.match(out,/최대 생명력 \+54/);
 assert.match(out,/Some unknown line/);
 assert.equal(localizePobItemText(s,'en',d),s);
 assert.equal(localizePobGem({name:'Spark',level:'20',quality:'20',enabled:true},'ko',d),
  '전기불꽃 레벨 20 퀄리티 20');
});

test('generated rare names use source-matched terms without claiming exact translation',()=>{
  assert.deepEqual(localizePobRareName('Gloom Salvation','ko',d),{
    name:'침울한 구원',approximate:true
  });
  assert.deepEqual(localizePobRareName('Unknown Salvation','ko',d),{
    name:'Unknown Salvation',approximate:false
  });
  assert.match(localizePobItemText('Rarity: RARE\nGloom Salvation\nAncestral Tiara','ko',d),
    /등급: 희귀\n침울한 구원\n선대의 티아라/);
  assert.equal(localizePobSlot('Weapon Swap 1'),'교체 무기 1');
});

test('escaped newline PoB jewels keep every line when translated',()=>{
  const literal='Rarity: Rare\\nIntegration Jewel\\n+12 to Life';
  const translated=localizePobItemText(literal,'ko',d);
  assert.match(translated,/등급: 희귀/);
  assert.match(translated,/Integration Jewel/);
  assert.match(translated,/생명력 \+12/);
  assert.equal(localizePobItemText(literal,'en',d),literal);
});


test('all fixed bridge calculation metric labels are Korean',()=>{
  for(const key of ["CombinedDPS","AverageDamage","TotalMin","TotalMax","ManaCost","minionDps","activeMinionLimit","LifeLeechRate","LifeLeechGainRate","EnergyShieldRegen","EnergyShieldLeechRate","ManaLeechRate","Ward","SpellBlockChance","LifeRegenRecovery","NetLifeRegen","EnergyShieldRegenRecovery","NetEnergyShieldRegen","ManaRegenRecovery","NetManaRegen","PhysicalResist","EvadeChance","MeleeEvadeChance","EffectiveBlockChance","EffectiveSpellBlockChance","AttackDodgeChance","SpellDodgeChance","FireResistTotal","ColdResistTotal","LightningResistTotal","ChaosResistTotal","FireResistOverCap","ColdResistOverCap","LightningResistOverCap","ChaosResistOverCap","TotalEHP","TotalNumberOfHits","SecondMinimalMaximumHitTaken","PhysicalMaximumHitTaken","FireMaximumHitTaken","ColdMaximumHitTaken","LightningMaximumHitTaken","ChaosMaximumHitTaken","MovementSpeedMod","EffectiveMovementSpeedMod","EnergyShieldRecharge","Str","Dex","Int","LifeRecoverable","ManaRecoverable","ManaUnreservedPercent","LifeUnreservedPercent","SpiritUnreservedPercent","CritEffect"])assert.match(localizePobMetric(key,'ko',{}),/[가-힣]/,key);
});


test('CALCS labels translate exact source phrases without changing arithmetic',async()=>{
  const {localizeBreakdownText,breakdownArray,breakdownTables}=await import('../assets/pob-localize.js');
  assert.equal(localizeBreakdownText('x 1.25 ^8(increased/reduced)'),'x 1.25 (증가/감소)');
  assert.equal(localizeBreakdownText('= 123.45'),'= 123.45');
  assert.equal(localizeBreakdownText('Unknown 12% formula'),'Unknown 12% formula');
  assert.deepEqual(breakdownArray({'10':'ten','2':'two',slots:{}}),['two','ten']);
  const input={slots:{1:{base:7,total:'23.00',source:'Tree'}}};
  const rows=breakdownTables(input);
  assert.equal(rows[0].rows[0].base,7);
  assert.equal(rows[0].rows[0].total,'23.00');
  assert.equal(rows[0].columns[0].key,'base');
  assert.equal(localizeBreakdownText(rows[0].columns[0].label),'기본값');
  assert.deepEqual(input,{slots:{1:{base:7,total:'23.00',source:'Tree'}}});
});

test('CALCS tables distinguish empty slot maps and native JSON arrays',async()=>{
  const {breakdownArray,breakdownTables}=await import('../assets/pob-localize.js');
  assert.deepEqual(breakdownTables({slots:{}}),[]);
  assert.deepEqual(breakdownTables({slots:[]}),[]);
  const rows=[{base:7,total:'7.00',source:'Global'}];
  assert.deepEqual(breakdownArray(rows),rows);
  assert.deepEqual(breakdownTables({slots:rows})[0].rows,rows);
  assert.deepEqual(breakdownTables({slots:{1:rows[0]}})[0].rows,rows);
  assert.deepEqual(breakdownTables({rowList:[{v:0}],colList:[{key:'v',label:'Value'}]})[0].rows,[{v:0}]);
});

test('native trigger annotations preserve numeric operands and unknown source text',async()=>{
  const {localizeBreakdownText}=await import('../assets/pob-localize.js');
  const cases=[
    ['= 70 ^8(maximum Energy)','= 70 (최대 에너지)'],
    ['x 1.57 ^8(increased Energy gained)','x 1.57 (에너지 획득량 증가)'],
    ['= 3.14 ^8(Energy per dodge roll metre, rounded down to 0.01)','= 3.14 (구르기 이동 거리(m)당 에너지, 0.01 단위 내림)'],
    ['/ 19.15 ^8(average dodge roll metres to reach 70 maximum Energy, 35% chance per skill to refund half of the Energy spent)','/ 19.15 (평균 구르기 이동 거리(m) · 최대 에너지 70 도달까지, 스킬별 소모 에너지 절반 반환 확률 35%)'],
    ['^8(4 whole metres of a 4.60m roll, 1.00 rolls per second)','(구르기 4.60m 중 정수 거리 4m, 초당 구르기 1.00회)'],
    ['^8(1.000s roll time, 1s / sqrt(1.00 roll speed x movement speed) / 1.00 action speed)','(구르기 시간 1.000초, 1초 / sqrt(1.00 구르기 속도 x 이동 속도) / 1.00 행동 속도)'],
    ['^80.50 Freezes per second, 200.00 base Energy each (Monster Power x 10)','초당 동결 0.50회, 각각 기본 에너지 200.00 (몬스터 위력 x 10)'],
    ['^8(frozen for 4.00s, each Freeze adds 500% to the Freeze threshold for 14s, stacking)','(동결 4.00초, 동결마다 한계치 500% 증가 (14초, 중첩))'],
    ['1 / 0.200s ^8(cooldown, rounded up to nearest server tick)','1 / 0.200s (재사용 대기시간, 서버 틱 단위 올림)'],
    ['x 1.50 ^8(unknown future condition)','x 1.50 (unknown future condition)'],
    ['= 0.123456 ^8per second','= 0.123456 초당']
  ];
  for(const [source,expected] of cases)assert.equal(localizeBreakdownText(source),expected,source);
  assert.equal(localizeBreakdownText('3.00 ^8(base Energy per Elemental Ailment from Spark)',d),'3.00 (원소 상태 이상당 기본 에너지 · 전기불꽃)');
});

test('native defence breakdown translates exact labels and preserves numeric operands',async()=>{
  const {localizeBreakdownText,localizePobMetric}=await import('../assets/pob-localize.js');
  const cases=[
    ['Armour contributing to reduction: 12500','피해 감소에 적용되는 방어도: 12500'],
    ['Reduction from Armour: 35%','방어도에 의한 피해 감소: 35%'],
    ['Reduction from Armour: 0.65','방어도에 의한 피해 감소: 0.65'],
    ['40% percent of Armour applies','방어도의 40% 적용'],
    ['Enemy Hit Damage After Resistance: 1200 ^8(total incoming damage)','저항 적용 후 적 명중 피해: 1200 (받는 총 피해)'],
    ['Base Cold Damage Taken: 0.25','기본 받는 냉기 피해: 0.25'],
    ['= 0.75 ^8(Penetration cannot bring resistances below 0)','= 0.75 (관통으로 저항을 0 미만으로 낮출 수 없음)'],
    ['* 1.25 ^8(recovery rate modifier)','* 1.25 (회복 속도 배율)'],
    ['- 123.4 ^8(degen)','- 123.4 (지속 손실)'],
    ['/ 8.00 ^8(over 8 seconds)','/ 8.00 (8초 동안)'],
    ['Energy Shield Regeneration:','에너지 보호막 재생:'],
    ['Energy Shield: 5000','에너지 보호막: 5000'],
    ['Final Chaos Damage taken:','최종 받는 카오스 피해:'],
    ['Gain no inherent bonus from Strength','힘의 기본 보너스 획득 불가'],
    ['1% increased Energy Shield per 2 Strength','힘 2당 에너지 보호막 1% 증가'],
    ['Unknown Defence: 0.12345','Unknown Defence: 0.12345']
  ];
  for(const [source,expected] of cases)assert.equal(localizeBreakdownText(source),expected,source);
  for(const key of ["AvoidAllDamageFromHitsChance","AvoidProjectilesChance","BlindAvoidChance","BlockChanceMax","BlockChanceOverCap","BlockDuration","BlockEffect","ComprehensiveNetEnergyShieldRegen","ComprehensiveNetLifeRegen","ComprehensiveNetManaRegen","ComprehensiveNetWardRegen","ComprehensiveTotalNetRegen","CurseAvoidChance","DamageTakenOnBlock","EffectiveAverageBlockChance","EffectiveSpellSuppressionChance","EnergyShieldOnBlock","EnergyShieldOnSpellBlock","EnergyShieldOnSuppress","EnergyShieldRechargeDelay","EnergyShieldRecoveryCap","EnergyShieldRecoveryRateMod","ImpaleAvoidChance","InterruptStunAvoidChance","LifeOnBlock","LifeOnSuppress","LifeRecharge","LifeRecoveryRateMod","ManaOnBlock","ManaRecoveryRateMod","NetWardRegen","ProjectileBlockChance","SelfStunChance","ShieldBlockChance","SilenceAvoidChance","SpellBlockChanceMax","SpellBlockChanceOverCap","SpellProjectileBlockChance","SpellSuppressionChance","SpellSuppressionChanceOverCap","SpellSuppressionEffect","StunAvoidChance","StunDuration","StunThreshold","TotalNetRegen","WardOnBlock","EHPSurvivalTime"])assert.match(localizePobMetric(key,'ko',{}),/[가-힣]/,key);
});

test('native offence calculations preserve precise operands and dynamic damage keys',async()=>{
  const {localizeBreakdownText,localizePobMetric}=await import('../assets/pob-localize.js');
  const cases=[
    ['x 1.25 ^8(added damage multiplier)','x 1.25 (추가 피해 배율)'],
    ['x 0.75 ^8(25% converted to other damage types)','x 0.75 (다른 피해 유형으로 25% 전환)'],
    ['+ 100 to 200 ^8(damage gained from other damage types)','+ 100 ~ 200 (다른 피해 유형에서 추가 획득한 피해)'],
    ['Crit is overcapped by 12.50% (50% increased Critical Hit Chance)','치명타 확률 상한 12.50% 초과 (치명타 확률 50% 증가)'],
    ['Chance on Crit: 100%','치명타 시 확률: 100%'],
    ['(1/3) x 20 + (2/3) x 40 = 33.3 ^8(average from crits)','(1/3) x 20 + (2/3) x 40 = 33.3 (치명타 평균 피해)'],
    ['x 1.50 ^8(multiplier from 50% chance to deal double damage)','x 1.50 (2배 피해 확률 50%에 의한 배율)'],
    ['Regular Hit Freeze buildup','일반 명중 동결 축적량'],
    ['Crit Avg: 15.7%','치명타 평균: 15.7%'],
    ['x 0.20 ^8(ailment deals 20% per second)','x 0.20 (상태 이상 초당 피해 20%)'],
    ['Effect of Chill: ^8(capped at 30%)','냉각 효과: (상한 30%)'],
    ['For freeze to apply for the minimum of 0.3 seconds, target must have no more than 12345 Ailment Threshold.','최소 0.3초 동안 동결을 적용하려면 대상의 상태 이상 한계치가 12345 이하여야 합니다.'],
    ['(minimum: 0.10s, maximum: 2.50s)','(최소: 0.10초, 최대: 2.50초)'],
    ['= 50.0 ^8total damage of all stacks','= 50.0 모든 중첩의 총 피해'],
    ['x 1.234567 ^8(unknown offence annotation)','x 1.234567 (unknown offence annotation)']
  ];
  for(const [source,expected] of cases)assert.equal(localizeBreakdownText(source),expected,source);
  for(const key of ["AccuracyHitChance","AccuracyHitChanceUncapped","ArmourBreakPerHit","AverageBurstHits","AverageHitToMonsterLifePercentage","BonusCritDotMultiplier","BurningGroundDPS","BurningGroundFromIgnite","CausticGroundDPS","CausticGroundFromPoison","ChaosPoisonChance","ChillDurationMod","ChillEffectMod","ChillSourceEffect","CorruptingBloodDPS","CullingDPS","DecayDPS","DoubleDamageChance","DoubleDamageChanceOnCrit","DoubleDamageEffect","EnergyShieldLeechAmountPerHit","EnergyShieldLeechGainPerHit","EnergyShieldOnHit","EnergyShieldOnHitRate","FreezeDurationMod","HitSpeed","HitTime","ImpaleChanceOnCrit","ImpaleDPS","ImpaleStoredDamage","KnockbackChanceOnCrit","KnockbackChanceOnHit","LifeLeechAmountPerHit","LifeLeechGainPerHit","LifeOnHit","LifeOnHitRate","ManaLeechGainPerHit","ManaOnHit","ManaOnHitRate","PreBifurcateCritChance","PreEffectiveCritMultiplier","PvpAverageDamage","PvpAverageHit","PvpTotalDPS","ReservationDPS","ScaledDamageEffect","SelfHitDamage","TripleDamageChance","TripleDamageChanceOnCrit","TripleDamageEffect","WithDotDPS","WithImpaleDPS"])assert.match(localizePobMetric(key,'ko',{}),/[가-힣]/,key);
  assert.equal(localizePobMetric('ColdSummedMinBase'),'냉기 합산 최소 기본 피해');
  assert.equal(localizePobMetric('FreezeBuildupAvg'),'동결 평균 축적량');
  assert.equal(localizePobMetric('IgniteChancePerHit'),'점화 명중당 확률');
  assert.equal(localizePobMetric('MainHand.ColdStoredCritAvg'),'주무기 · 냉기 저장된 평균 치명타 피해');
  assert.equal(localizePobMetric('Minion.TotalDPS'),'소환수 · 전체 DPS');
  assert.equal(localizePobMetric('ColdFutureUnrecognized'),'ColdFutureUnrecognized');
  assert.equal(localizePobMetric('MainHand.ColdStoredCritAvg','en'),'MainHand.ColdStoredCritAvg');
});

test('localization audit counts unique displayed targets without masking partial namespaces or formulas',async()=>{
  const {auditCalculationLocalization}=await import('../assets/pob-localize.js');
  const raw={values:{Life:0,'MainHand.FutureMetric':2,FutureMetric:3,FullDPS:4},nonFinite:{Mana:'Infinity'},skill:{name:'Spark',info:'x 1.25 (unknown future annotation)'}};
  const details={entries:{Life:{1:'= 12.34',2:'x 1.25 (increased/reduced)',3:'x 1.25 (increased/reduced)',4:'x 1.25 (unknown future annotation)',slots:[{base:7,total:'7.00',source:'Tree'}],footer:'Unknown footer'}}};
  const original=JSON.stringify({raw,details});
  const result=auditCalculationLocalization(raw,details,d);
  assert.deepEqual([result.main.total,result.main.translated,result.main.partial,result.main.untranslated,result.main.neutral],[7,4,1,2,0]);
  assert.equal(result.main.coverage,4/7*100);
  assert(result.main.missing.some(row=>row.source==='MainHand.FutureMetric'&&row.state==='partial'));
  assert(result.calcs.neutral>0);
  assert(result.calcs.missing.some(row=>row.source==='Unknown footer'));
  assert.equal(result.calcs.missing.filter(row=>row.source==='x 1.25 (unknown future annotation)').length,1);
  assert.equal(JSON.stringify({raw,details}),original);
  assert.deepEqual(auditCalculationLocalization(null,null,d),{main:null,calcs:null});
  const duplicate=auditCalculationLocalization(null,{entries:{Life:['Unknown','Unknown']}},d).calcs;
  assert.equal(duplicate.missing[0].occurrences,2);
  assert.equal(duplicate.targets,2);
});

test('native defence and utility metric families localize only known source suffixes',()=>{
  for(const key of ["ActionSpeedMod","AilmentThreshold","ArmourDefense","AttackDodgeChanceOverCap","AverageEvadeChance","AverageNotHitChance","BlindEffectMod","CappingES","CappingLife","ChaosInoculation","ConfiguredEvadeChance","ConfiguredNotHitChance","CorruptedBloodImmunity","CritExtraDamageReduction","CurseEffectOnSelf","DamageReductionMax","DebuffExpirationModifier","DebuffExpirationRate","DeflectChance","DeflectEffect","DeflectionRating","EffectiveAttackDodgeChance","EffectiveSpellDodgeChance","ExposureEffectOnSelf","FullLifePercentage","HinderImmunity","KnockbackImmunity","LifeBelowHalfLossLostOverTime","LifeHitPool","LifeLossLostOverTime","LightRadiusMod","LowLifePercentage","LowestOfArmourAndEvasion","LowestOfMaximumLifeAndMaximumMana","MaimImmunity","MaximumEnergyShield","MeleeEvasion","MeleeNotHitChance","MinimumBypass","ProjectileEvadeChance","ProjectileEvasion","ProjectileNotHitChance","PvPTotalTakenHit","RawArmourDefense","SelfBlindDuration","SpellDodgeChanceOverCap","SpellEvadeChance","SpellEvasion","SpellNotHitChance","SpellProjectileEvadeChance","SpellProjectileEvasion","SpellProjectileNotHitChance","TotalBuildDegen","TotalDegen","UntypedNotHitChance","WeaponSwapSpeed","WeaponSwapSpeedMod","WitherEffectOnSelf","enemySkillTime","ActiveBrandLimit","ActiveMineLimit","ActiveMinionLimit","ActiveTotemLimit","ActiveTrapLimit","AreaOfEffectMod","AreaOfEffectModSecondary","AreaOfEffectModTertiary","AreaOfEffectRadius","AreaOfEffectRadiusMetres","AreaOfEffectRadiusSecondary","AreaOfEffectRadiusSecondaryMetres","AreaOfEffectRadiusTertiary","AreaOfEffectRadiusTertiaryMetres","AuraDuration","AuraEffectMod","BaseCorpseLife","BoltCount","BounceCount","BrandAttachmentRange","BrandAttachmentRangeMetre","BrandTicks","CastRate","Chain","ChainMax","ChainRemaining","ChanceToNotConsumeAmmo","ChanceToReloadInstantly","ChannelSpeed","ChannelTime","ChaosGainPerFlame","CombinedAvg","CombinedAvgToMonsterLife","CorpseLevel","CorpseLife","CorpseLifeInc","CullMultiplier","CullPercent","CurseDelay","CurseDelayBase","CurseEffectMod","DecayDuration","DetonationTime","DpsMultiplier","DurationMod","DurationSecondary","DurationTertiary","EffectiveBoltCount","EffectiveCooldown","EffectiveReloadTime","EnemyEnergyShieldRegen","EnemyLifeRegen","EnemyManaRegen","EnemyStunDuration","EnemyStunThresholdMod","EnergyShieldLeechAmountTotal","EnergyShieldLeechInstantProportion","EnergyShieldLeechRateTotal","EnergyShieldOnKill","FiringRate","ForkCountMax","ForkRemaining","ForkedCount","HazardRearmChance","IceCrystalLife","ImpaleChance","ImpaleModifier","ImpaleStacks","ImpaleStacksMax","KnockbackChance","KnockbackDistance","LifeFlask1MaxCharges","LifeFlask2MaxCharges","LifeFlaskRecovery","LifeGainPerRemnant","LifeLeechAmountTotal","LifeLeechInstances","LifeLeechRateOverTime","LifeLeechRateTotal","LifeOnKill","LinkEffectMod","ManaCostPayablePool","ManaFlask1MaxCharges","ManaFlask2MaxCharges","ManaGainPerRemnant","ManaLeechGainRate","ManaOnKill","MarkEffectMod","MineAuraRadius","MineAuraRadiusMetre","MineDetonationRadius","MineDetonationRadiusMetre","MineLayingSpeed","MineLayingTime","MineThrowCount","MinionRevivalSpeed","MovementSpeedWhileUsingSkill","MovementSpeedWhileUsingSkillPercent","ParryDebuffDuration","ParryDebuffMagnitudeMod","PierceCount","PiercedCount","ProjectileCount","ProjectileSpeedMod","QuantityMultiplier","ReloadRate","ReloadTime","RemnantEffectMod","RepeatCount","Repeats","ReservationDpsMultiplier","ReserveDuration","SealCooldown","SealMax","SoulGainPreventionDuration","SpeedModTertiary","SplitCount","StoredUses","StrikeTargets","SummonedMinionsPerCast","SustainableTrauma","TerrainChain","Time","TimeMaxSeals","TotalDotInstance","TotalFiringTime","TotemActionSpeed","TotemArmour","TotemBlockChance","TotemDuration","TotemDurationMod","TotemEnergyShield","TotemLife","TotemLifeMod","TotemPlacementSpeed","TotemPlacementTime","TotemsSummoned","TrapCooldown","TrapThrowCount","TrapThrowingSpeed","TrapThrowingTime","TrapTriggerRadius","TrapTriggerRadiusMetre","TriggerOverlaps","TriggerTime","WarcryCastTime","WarcryEffectMod","WeaponRange","WeaponRangeMetre","enemyBlockChance"])assert.match(localizePobMetric(key,'ko',{}),/[가-힣]/,key);
  assert.equal(localizePobMetric('ColdTakenHitMult'),'냉기 받는 명중 피해 배율');
  assert.equal(localizePobMetric('ChaosEnergyShieldBypass'),'카오스 에너지 보호막 우회');
  assert.equal(localizePobMetric('LifeRecoupRecoveryAvg'),'생명력 평균 회생 회복량');
  assert.equal(localizePobMetric('WardRegenRecovery'),'룬 수호 재생 회복량');
  assert.equal(localizePobMetric('ColdFutureUnrecognized'),'ColdFutureUnrecognized');
  assert.equal(localizePobMetric('ManaFutureUnrecognized'),'ManaFutureUnrecognized');
});

test('gain as extra and conversion remain distinct; configuration labels use native identifiers',async()=>{
  const {localizeConfigLabel}=await import('../assets/pob-localize.js');
  assert.equal(localizePobItemLine('Gain 6% of Elemental Damage as Extra Lightning Damage'),'원소 피해의 6%를 추가 번개 피해로 획득');
  assert.equal(localizePobItemLine('Gain 12.5% of Cold Damage as Extra Chaos Damage'),'냉기 피해의 12.5%를 추가 카오스 피해로 획득');
  assert.equal(localizePobItemLine('25% of Physical Damage Converted to Cold Damage'),'물리 피해의 25%를 냉기 피해로 전환');
  assert.equal(localizeConfigLabel('conditionKilledRecently','Have you Killed Recently?'),'최근 적을 처치했습니까?');
  assert.equal(localizeConfigLabel('futureCondition','Unknown Condition'),'Unknown Condition');
});


test('localized damage ranges retain signs, precision, and source arithmetic',async()=>{
  const {localizeBreakdownText}=await import('../assets/pob-localize.js');
  const cases=[
    ['+ 100 to 200 ^8(damage gained from other damage types)','+ 100 ~ 200 (다른 피해 유형에서 추가 획득한 피해)'],
    ['66.25 to 99.75 ^8(damage from skill)','66.25 ~ 99.75 (스킬 피해)'],
    ['0 to 0 ^8(total damage)','0 ~ 0 (총 피해)'],
    ['= 66.0 to 99.0','= 66.0 ~ 99.0'],
    ['x 1.234567 ^8(unknown offence annotation)','x 1.234567 (unknown offence annotation)']
  ];
  for(const [source,expected] of cases){
    const actual=localizeBreakdownText(source);
    assert.equal(actual,expected,source);
    assert.deepEqual(actual.match(/\\d+(?:\\.\\d+)?/g),source.replace(/\\^x[0-9a-f]{6}|\\^[0-9]/gi,'').match(/\\d+(?:\\.\\d+)?/g),source);
  }
});
