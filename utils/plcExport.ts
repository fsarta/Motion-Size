import { TreeNode } from '../types';
import { calculateAxisDynamics } from './physics';

export type PlcTargetSystem = 'siemens' | 'beckhoff' | 'rockwell' | 'plcopen';

export interface PlcExportResult {
  filename: string;
  language: 'scl' | 'xml' | 'l5x' | 'st';
  mimeType: string;
  code: string;
  instructions: string;
}

/**
 * Generates ready-to-import industrial PLC code and motion configuration files.
 */
export function generatePlcMotionCode(
  axisNode: TreeNode,
  target: PlcTargetSystem,
  options: { includeCamTables?: boolean; axisIndex?: number } = {}
): PlcExportResult {
  const p = axisNode.parameters || {};
  const dyn = calculateAxisDynamics(p);
  const axisName = (axisNode.label || 'Axis_1').replace(/[^a-zA-Z0-9_]/g, '_');
  const axisIndex = options.axisIndex ?? 1;

  const isLinear = p.axisUsage === 'Linear';
  const unit = isLinear ? 'mm' : 'deg';
  const feedConstant = parseFloat(String(p.feedConstant || 10));
  const gearboxRatio = dyn.gearboxRatio;
  const maxVel = parseFloat(String(p.maxVelocity || (p.ratedSpeed ? (p.ratedSpeed / 60) * (feedConstant / gearboxRatio) : 500)));
  const maxAcc = parseFloat(String(p.maxAcceleration || 2500));
  const maxJerk = parseFloat(String(p.maxJerk || 25000));
  const ratedTorque = parseFloat(String(p.ratedTorque || 7.5));
  const peakTorque = parseFloat(String(p.peakTorque || 18.0));

  // =========================================================================
  // 1. SIEMENS TIA PORTAL (SCL + Technology Object Definition)
  // =========================================================================
  if (target === 'siemens') {
    const code = `// ===========================================================================
// Siemens TIA Portal S7-1500 / S7-1500T Motion Control
// Axis Technological Object Configuration: "${axisName}"
// Generated automatically by Motion-Size Electromechanical Sizer
// Date: ${new Date().toISOString().split('T')[0]}
// ===========================================================================

DATA_BLOCK "TO_${axisName}"
{ S7_Optimized_Access := 'TRUE' }
VERSION : 0.1
NON_RETAIN
   VAR
      // Mechanics and Dynamics Parameter Set
      AxisData : Struct
         AxisName : String[32] := '${axisName}';
         AxisType : Int := ${isLinear ? 1 : 2}; // 1 = Linear, 2 = Rotary
         EngineeringUnit : String[8] := '${unit}';
         FeedConstant : Real := ${feedConstant.toFixed(3)}; // [${unit}/rev]
         GearboxRatio : Real := ${gearboxRatio.toFixed(3)}; // [motor_rev / output_rev]
         MaxVelocity : Real := ${maxVel.toFixed(2)}; // [${unit}/s]
         MaxAcceleration : Real := ${maxAcc.toFixed(2)}; // [${unit}/s²]
         MaxDeceleration : Real := ${maxAcc.toFixed(2)}; // [${unit}/s²]
         MaxJerk : Real := ${maxJerk.toFixed(2)}; // [${unit}/s³]
         RatedTorque : Real := ${ratedTorque.toFixed(2)}; // [Nm]
         PeakTorqueLimit : Real := ${peakTorque.toFixed(2)}; // [Nm]
         InertiaRatio : Real := ${dyn.inertiaRatio.toFixed(2)}; // [J_load / J_motor]
         MotorModel : String[64] := '${p.motorVendor || 'Siemens'} ${p.motorModel || '1FK2'}';
         DriveModel : String[64] := '${p.driveVendor || 'Siemens'} ${p.driveModel || 'S210'}';
      END_STRUCT;
   END_VAR
BEGIN
END_DATA_BLOCK

FUNCTION_BLOCK "FB_DriveControl_${axisName}"
{ S7_Optimized_Access := 'TRUE' }
VERSION : 0.1
VAR_INPUT
   Enable : Bool;
   ResetFault : Bool;
   ExecuteJogPos : Bool;
   ExecuteJogNeg : Bool;
   ExecuteMovePos : Bool;
   TargetPosition : Real;
   TargetVelocity : Real;
END_VAR
VAR_OUTPUT
   StatusActive : Bool;
   StatusInPosition : Bool;
   StatusError : Bool;
   ErrorCode : Word;
   ActualPosition : Real;
   ActualTorqueNm : Real;
END_VAR
VAR
   instMC_Power : MC_Power;
   instMC_Reset : MC_Reset;
   instMC_MoveAbsolute : MC_MoveAbsolute;
   instMC_Jog : MC_Jog;
END_VAR

BEGIN
   // 1. Servo Axis Power Stage Control
   #instMC_Power(
      Axis := "TO_${axisName}",
      Enable := #Enable,
      StartMode := 1,
      StopMode := 0
   );
   #StatusActive := #instMC_Power.Status;

   // 2. Drive Fault Reset
   #instMC_Reset(
      Axis := "TO_${axisName}",
      Execute := #ResetFault
   );

   // 3. Absolute Positioning Execution
   #instMC_MoveAbsolute(
      Axis := "TO_${axisName}",
      Execute := #ExecuteMovePos,
      Position := #TargetPosition,
      Velocity := SEL(G := #TargetVelocity > 0.0, IN0 := ${maxVel.toFixed(1)}, IN1 := #TargetVelocity),
      Acceleration := ${maxAcc.toFixed(1)},
      Deceleration := ${maxAcc.toFixed(1)},
      Jerk := ${maxJerk.toFixed(1)}
   );
   #StatusInPosition := #instMC_MoveAbsolute.Done;
END_FUNCTION_BLOCK
`;

    return {
      filename: `TO_${axisName}_Siemens.scl`,
      language: 'scl',
      mimeType: 'text/plain',
      code,
      instructions: 'In TIA Portal: Open project -> Add External Source file -> Select this .scl file -> Right click -> Generate blocks from source.'
    };
  }

  // =========================================================================
  // 2. BECKHOFF TWINCAT 3 (NC XML Axis + Structured Text POU)
  // =========================================================================
  if (target === 'beckhoff') {
    const code = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<!-- Beckhoff TwinCAT 3 Motion NC Configuration -->
<!-- Axis: ${axisName} | Generated by Motion-Size -->
<TreeItem>
  <ItemName>${axisName}</ItemName>
  <PathName>TINC^NC-Task 1 SAF^Axes^${axisName}</PathName>
  <ItemType>2</ItemType>
  <AxisDef>
    <AxisType>${isLinear ? '1' : '2'}</AxisType>
    <UnitName>${unit}</UnitName>
    <VeloMax>${maxVel.toFixed(3)}</VeloMax>
    <Acc>${maxAcc.toFixed(3)}</Acc>
    <Dec>${maxAcc.toFixed(3)}</Dec>
    <Jerk>${maxJerk.toFixed(3)}</Jerk>
    <EncType>5</EncType>
    <ScaleFactorNumerator>${feedConstant.toFixed(4)}</ScaleFactorNumerator>
    <ScaleFactorDenominator>${(gearboxRatio * 1048576).toFixed(0)}</ScaleFactorDenominator>
    <PosLagValueMax>5.0</PosLagValueMax>
    <TorqueLimitPositive>${peakTorque.toFixed(2)}</TorqueLimitPositive>
    <TorqueLimitNegative>-${peakTorque.toFixed(2)}</TorqueLimitNegative>
  </AxisDef>
</TreeItem>

// ===========================================================================
// Beckhoff TwinCAT 3 Structured Text POU
// ===========================================================================
PROGRAM PRG_${axisName}
VAR
    AxisRef : AXIS_REF;
    fbPower : MC_Power;
    fbReset : MC_Reset;
    fbMoveAbs : MC_MoveAbsolute;
    fbStop : MC_Stop;
    
    bEnable : BOOL := TRUE;
    bMoveExecute : BOOL;
    fTargetPos : LREAL := 100.0;
    fTargetVel : LREAL := ${maxVel.toFixed(1)};
    
    bDone : BOOL;
    bBusy : BOOL;
    bError : BOOL;
END_VAR

// Call NC axis cyclic refresh
AxisRef.ReadStatus();

// Drive Power control
fbPower(
    Axis := AxisRef,
    Enable := bEnable,
    Enable_Positive := TRUE,
    Enable_Negative := TRUE,
    Override := 100.0
);

// Motion Command
fbMoveAbs(
    Axis := AxisRef,
    Execute := bMoveExecute,
    Position := fTargetPos,
    Velocity := fTargetVel,
    Acceleration := ${maxAcc.toFixed(1)},
    Deceleration := ${maxAcc.toFixed(1)},
    Jerk := ${maxJerk.toFixed(1)},
    Done => bDone,
    Busy => bBusy,
    Error => bError
);
`;

    return {
      filename: `${axisName}_TwinCAT3.xml`,
      language: 'xml',
      mimeType: 'application/xml',
      code,
      instructions: 'In TwinCAT 3: Right click Motion > Axes > Import Axis, and paste the ST code into your PLC POU.'
    };
  }

  // =========================================================================
  // 3. ROCKWELL AUTOMATION STUDIO 5000 (L5X Routine Export)
  // =========================================================================
  if (target === 'rockwell') {
    const code = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RSLogix5000Content SchemaRevision="1.0" SoftwareRevision="33.00" TargetName="${axisName}" TargetType="Routine" ContainsContext="true" ExportDate="${new Date().toISOString()}">
  <Controller Use="Context" Name="Motion_Controller">
    <Tags Use="Context">
      <Tag Name="${axisName}" TagType="Base" DataType="AXIS_CIP_DRIVE"/>
      <Tag Name="MS_${axisName}_Power" TagType="Base" DataType="MOTION_INSTRUCTION"/>
      <Tag Name="MS_${axisName}_Move" TagType="Base" DataType="MOTION_INSTRUCTION"/>
    </Tags>
    <Routines Use="Context">
      <Routine Use="Target" Name="R02_${axisName}" Type="RLL">
        <RLLContent>
          <Rung Number="0" Type="N">
            <Comment>
              <![CDATA[Servo Axis: ${axisName} | Motor: ${p.motorModel || 'Kinetix'} | Gearbox: i=${gearboxRatio}:1]]>
            </Comment>
            <Text>
              <![CDATA[MSO(MS_${axisName}_Power,${axisName});]]>
            </Text>
          </Rung>
          <Rung Number="1" Type="N">
            <Comment>
              <![CDATA[Position Motion Command with S-Curve Jerk Smoothing]]>
            </Comment>
            <Text>
              <![CDATA[MAM(MS_${axisName}_Move,${axisName},0,0.0,${maxVel.toFixed(1)},1,${maxAcc.toFixed(1)},1,${maxAcc.toFixed(1)},1,0,0,${maxJerk.toFixed(1)},0,0,0);]]>
            </Text>
          </Rung>
        </RLLContent>
      </Routine>
    </Routines>
  </Controller>
</RSLogix5000Content>
`;

    return {
      filename: `${axisName}_Studio5000.L5X`,
      language: 'l5x',
      mimeType: 'application/xml',
      code,
      instructions: 'In Rockwell Studio 5000: Right click Routine in your Motion Program > Import Component / Routine > Select .L5X file.'
    };
  }

  // =========================================================================
  // 4. STANDARD PLCOPEN XML (IEC 61131-3: CoDeSys, Schneider, Omron)
  // =========================================================================
  const code = `<?xml version="1.0" encoding="utf-8"?>
<project xmlns="http://www.plcopen.org/xml/tc6_0201">
  <fileHeader companyName="Motion-Size Engineering" productName="PLCopen Motion Export" productVersion="2.5.0" creationDateTime="${new Date().toISOString()}"/>
  <contentHeader name="Motion_${axisName}">
    <coordinateInfo>
      <fbd><scaling x="1" y="1"/></fbd>
      <ld><scaling x="1" y="1"/></ld>
      <sfc><scaling x="1" y="1"/></sfc>
    </coordinateInfo>
  </contentHeader>
  <types>
    <dataTypes/>
    <pous>
      <pou name="FB_${axisName}_Motion" pouType="functionBlock">
        <interface>
          <inputVars>
            <variable name="bEnable"><type><BOOL/></type></variable>
            <variable name="bExecuteMove"><type><BOOL/></type></variable>
            <variable name="fPosition"><type><LREAL/></type></variable>
            <variable name="fVelocity"><type><LREAL/></type><initialValue><simpleValue value="${maxVel.toFixed(1)}"/></initialValue></variable>
          </inputVars>
          <outputVars>
            <variable name="bPowerActive"><type><BOOL/></type></variable>
            <variable name="bInPosition"><type><BOOL/></type></variable>
            <variable name="bError"><type><BOOL/></type></variable>
          </outputVars>
          <localVars>
            <variable name="AxisRef"><type><derived name="AXIS_REF"/></type></variable>
            <variable name="instMC_Power"><type><derived name="MC_Power"/></type></variable>
            <variable name="instMC_MoveAbsolute"><type><derived name="MC_MoveAbsolute"/></type></variable>
          </localVars>
        </interface>
        <body>
          <ST>
            <![CDATA[
// Motion-Size PLCopen Axis Control
instMC_Power(Axis := AxisRef, Enable := bEnable, Status => bPowerActive);

instMC_MoveAbsolute(
    Axis := AxisRef,
    Execute := bExecuteMove,
    Position := fPosition,
    Velocity := fVelocity,
    Acceleration := ${maxAcc.toFixed(1)},
    Deceleration := ${maxAcc.toFixed(1)},
    Jerk := ${maxJerk.toFixed(1)},
    Done => bInPosition,
    Error => bError
);
            ]]>
          </ST>
        </body>
      </pou>
    </pous>
  </types>
  <instances>
    <configurations/>
  </instances>
</project>
`;

  return {
    filename: `${axisName}_PLCopen.xml`,
    language: 'xml',
    mimeType: 'application/xml',
    code,
    instructions: 'Compatible with CODESYS V3.5, Omron Sysmac Studio, Schneider EcoStruxure Machine Expert. Import directly via Project > Import XML.'
  };
}
