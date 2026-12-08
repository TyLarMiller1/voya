using UnrealBuildTool;

public class DistortedLightData : ModuleRules
{
	public DistortedLightData(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsageMode = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new string[] { "Core", "CoreUObject", "Engine" });
	}
}
